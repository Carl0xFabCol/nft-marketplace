import { describe, expect, it } from "vitest"
import { domainSeparator, zeroAddress, type Address } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { CHAIN_IDS, getSeaportChainConfig, SEAPORT_1_6_ADDRESS } from "@marketplace/shared"
import {
  buildCollectionOffer,
  buildListing,
  buildTokenOffer,
  feeFor,
  fulfillCollectionOfferCall,
  fulfillOrderCall,
  ItemType,
  nativeValueFor,
  OrderType,
  OrderValidationError,
  orderDigest,
  orderTypedData,
  randomSalt,
  seaportDomain,
  splitPrice,
  validateOrder,
  validateOrderShape,
  type OrderComponents,
  type OrderRules,
} from "./index"

const CHAIN = CHAIN_IDS.ELYSIUM_MAINNET
const WHYPE = getSeaportChainConfig(CHAIN).wrappedNative
const SAFE = "0x000000000000000000000000000000000000fee1" as Address
const CREATOR = "0x00000000000000000000000000000000c0ffee00" as Address
const COLLECTION = "0x00000000000000000000000000000000000a11ce" as Address
const seller = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000000a11ce")
const bidder = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000b0b")

const NOW = 1_800_000_000n
const times = { startTime: NOW, endTime: NOW + 7n * 86_400n, salt: 42n, counter: 0n }
const fee = { feeBps: 100, feeRecipient: SAFE }
const rules: OrderRules = { chainId: CHAIN, seaport: SEAPORT_1_6_ADDRESS, currency: WHYPE, feeBps: 100, feeRecipient: SAFE, now: NOW }

const sign = (c: OrderComponents, account = seller) => account.signTypedData(orderTypedData(c, CHAIN, SEAPORT_1_6_ADDRESS))
const listing = (overrides: Partial<Parameters<typeof buildListing>[0]> = {}) =>
  buildListing({ ...times, fee, seller: seller.address, collection: COLLECTION, tokenId: 7n, price: 1_234_567_890_123_456_789n, ...overrides })

function expectCode(fn: () => unknown, code: string) {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(OrderValidationError)
    expect((e as OrderValidationError).code).toBe(code)
    return
  }
  throw new Error(`expected OrderValidationError ${code}`)
}

describe("fees", () => {
  it("rounds the fee down and leaves the exact remainder to the seller", () => {
    expect(feeFor(1_234_567_890_123_456_789n, 100)).toBe(12_345_678_901_234_567n)
    const s = splitPrice(1_000n, 100, { recipient: CREATOR, amount: 50n })
    expect(s).toEqual({ price: 1_000n, fee: 10n, royalty: 50n, sellerProceeds: 940n })
    expect(s.fee + s.royalty + s.sellerProceeds).toBe(s.price)
  })

  it("rejects fees outside 0..10 % and splits that leave the seller nothing", () => {
    expect(() => feeFor(1n, 1_001)).toThrow(RangeError)
    expect(() => feeFor(1n, -1)).toThrow(RangeError)
    expect(() => feeFor(1n, 1.5)).toThrow(RangeError)
    expect(() => splitPrice(100n, 100, { recipient: CREATOR, amount: 99n })).toThrow(/positive amount/)
    expect(() => splitPrice(0n, 100)).toThrow(/positive/)
  })
})

describe("EIP-712", () => {
  it("matches the domain separator Seaport reports on Elysium mainnet", () => {
    // Read with cast from information() on chain 99901 (2026-12-15).
    expect(domainSeparator({ domain: seaportDomain(CHAIN, SEAPORT_1_6_ADDRESS) })).toBe(
      "0x2655931339ab1cfedfe7a110a633f685062c45b7fef2af5eddcd8b32d34d3b3f",
    )
  })

  it("gives different digests on different chains", () => {
    const c = listing()
    expect(orderDigest(c, CHAIN, SEAPORT_1_6_ADDRESS)).not.toBe(orderDigest(c, 999, SEAPORT_1_6_ADDRESS))
  })
})

describe("builders", () => {
  it("builds a listing: seller first, then fee, then the optional royalty", () => {
    const c = listing({ price: 1_000n, royalty: { recipient: CREATOR, amount: 20n } })
    expect(c.offer).toEqual([{ itemType: ItemType.ERC721, token: COLLECTION, identifierOrCriteria: 7n, startAmount: 1n, endAmount: 1n }])
    expect(c.consideration.map((i) => [i.recipient, i.endAmount])).toEqual([
      [seller.address, 970n],
      [SAFE, 10n],
      [CREATOR, 20n],
    ])
    expect(c.orderType).toBe(OrderType.FULL_OPEN)
    expect(nativeValueFor(c)).toBe(1_000n)
  })

  it("omits a zero fee and a missing royalty", () => {
    const c = listing({ price: 1_000n, fee: { feeBps: 0, feeRecipient: SAFE } })
    expect(c.consideration).toHaveLength(1)
  })

  it("builds a token offer in WHYPE", () => {
    const c = buildTokenOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, tokenId: 7n, currency: WHYPE, price: 2_000n })
    expect(c.offer[0]).toMatchObject({ itemType: ItemType.ERC20, token: WHYPE, endAmount: 2_000n })
    expect(c.consideration[0]).toMatchObject({ itemType: ItemType.ERC721, identifierOrCriteria: 7n, recipient: bidder.address })
    expect(c.consideration[1]).toMatchObject({ itemType: ItemType.ERC20, token: WHYPE, endAmount: 20n, recipient: SAFE })
    expect(nativeValueFor(c)).toBe(0n)
  })

  it("builds a partially fillable collection offer for several tokens", () => {
    const c = buildCollectionOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, currency: WHYPE, pricePerToken: 1_000n, quantity: 3n })
    expect(c.orderType).toBe(OrderType.PARTIAL_OPEN)
    expect(c.offer[0].endAmount).toBe(3_000n)
    expect(c.consideration[0]).toMatchObject({ itemType: ItemType.ERC721_WITH_CRITERIA, identifierOrCriteria: 0n, endAmount: 3n })
    expect(c.consideration[1].endAmount).toBe(30n)
    const call = fulfillCollectionOfferCall(SEAPORT_1_6_ADDRESS, c, "0x", 9n)
    expect(call.args[0].numerator).toBe(1n)
    expect(call.args[0].denominator).toBe(3n)
    expect(call.args[1][0]).toMatchObject({ side: 1, index: 0n, identifier: 9n })
  })

  it("rejects bad times and quantities", () => {
    expect(() => listing({ endTime: NOW })).toThrow(/endTime/)
    expect(() => buildCollectionOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, currency: WHYPE, pricePerToken: 1n, quantity: 0n })).toThrow(/quantity/)
  })

  it("makes 256-bit random salts", () => {
    const a = randomSalt()
    expect(a).toBeLessThan(2n ** 256n)
    expect(a).not.toBe(randomSalt())
  })
})

describe("validation", () => {
  it("accepts each order kind built with the current fee", () => {
    expect(validateOrderShape(listing({ price: 1_000n, royalty: { recipient: CREATOR, amount: 30n } }), rules)).toMatchObject({
      kind: "listing", price: 1_000n, fee: 10n, royalty: 30n, tokenId: 7n,
    })
    const offer = buildTokenOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, tokenId: 7n, currency: WHYPE, price: 2_000n })
    expect(validateOrderShape(offer, rules)).toMatchObject({ kind: "token_offer", price: 2_000n, fee: 20n })
    const coll = buildCollectionOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, currency: WHYPE, pricePerToken: 1_000n, quantity: 2n })
    expect(validateOrderShape(coll, rules)).toMatchObject({ kind: "collection_offer", price: 1_000n, quantity: 2n, tokenId: null, fee: 10n })
  })

  it("accepts an order signed under an older, higher fee", () => {
    expect(validateOrderShape(listing({ fee: { feeBps: 200, feeRecipient: SAFE } }), rules).kind).toBe("listing")
  })

  it("rejects a fee below the one in force, or a missing fee", () => {
    expectCode(() => validateOrderShape(listing({ fee: { feeBps: 50, feeRecipient: SAFE } }), rules), "fee")
    expectCode(() => validateOrderShape(listing({ fee: { feeBps: 100, feeRecipient: CREATOR } }), rules), "fee")
  })

  it("rejects zones, conduits, expired orders and moving prices", () => {
    const base = listing()
    expectCode(() => validateOrderShape({ ...base, zone: CREATOR }, rules), "zone")
    expectCode(() => validateOrderShape({ ...base, conduitKey: `0x${"11".repeat(32)}` }, rules), "conduit")
    expectCode(() => validateOrderShape(base, { ...rules, now: base.endTime }), "expired")
    expectCode(() => validateOrderShape(listing({ endTime: NOW + 400n * 86_400n }), rules), "duration")
    const dutch = { ...base, consideration: base.consideration.map((i, n) => (n === 0 ? { ...i, startAmount: i.endAmount * 2n } : i)) }
    expectCode(() => validateOrderShape(dutch, rules), "amounts")
  })

  it("rejects a listing that does not pay the seller first, or pays in a token", () => {
    const base = listing()
    expectCode(() => validateOrderShape({ ...base, consideration: [...base.consideration].reverse() }, rules), "seller")
    const erc20 = { ...base, consideration: base.consideration.map((i) => ({ ...i, itemType: ItemType.ERC20, token: WHYPE })) }
    expectCode(() => validateOrderShape(erc20, rules), "currency")
  })

  it("rejects offers in another currency", () => {
    const offer = buildTokenOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, tokenId: 7n, currency: CREATOR, price: 2_000n })
    expectCode(() => validateOrderShape(offer, rules), "currency")
  })

  it("checks the signature against the offerer", async () => {
    const c = listing()
    await expect(validateOrder(c, await sign(c), rules)).resolves.toMatchObject({ kind: "listing" })
    await expect(validateOrder(c, await sign(c, bidder), rules)).rejects.toMatchObject({ code: "signature" })
    const tampered = { ...c, consideration: c.consideration.map((i, n) => (n === 0 ? { ...i, recipient: bidder.address, startAmount: i.endAmount, endAmount: i.endAmount } : i)) }
    await expect(validateOrder(tampered, await sign(c), rules)).rejects.toBeInstanceOf(OrderValidationError)
  })

  it("builds the fulfillOrder call with the native value", () => {
    const c = listing({ price: 1_000n })
    const call = fulfillOrderCall(SEAPORT_1_6_ADDRESS, c, "0x1234")
    expect(call.value).toBe(1_000n)
    expect(call.args[0].parameters.totalOriginalConsiderationItems).toBe(2n)
    expect("counter" in call.args[0].parameters).toBe(false)
    expect(call.args[1]).toBe(`0x${"00".repeat(32)}`)
    expect(zeroAddress).toBe(c.zone)
  })
})
