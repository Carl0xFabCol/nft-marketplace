import { describe, expect, it, vi } from "vitest"
import { verifyTypedData, zeroAddress, type Address, type Hex } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { CHAIN_IDS, getSeaportChainConfig, SEAPORT_1_6_ADDRESS } from "@marketplace/shared"
import {
  buildCollectionOffer,
  buildListing,
  buildTokenOffer,
  orderHash,
  orderTypedData,
  OrderValidationError,
  parseOrderComponents,
  serializeOrderComponents,
  submitOrder,
  type ChainReader,
  type OrderComponents,
  type OrderRow,
  type OrderStore,
} from "./index"

const CHAIN = CHAIN_IDS.ELYSIUM_MAINNET
const WHYPE = getSeaportChainConfig(CHAIN).wrappedNative
const SAFE = "0x000000000000000000000000000000000000fee1" as Address
const COLLECTION = "0x00000000000000000000000000000000000a11ce" as Address
const seller = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000000a11ce")
const bidder = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000b0b")
const NOW = 1_800_000_000n
const times = { startTime: NOW, endTime: NOW + 7n * 86_400n, salt: 42n, counter: 0n }
const fee = { feeBps: 100, feeRecipient: SAFE }
const ONE = 10n ** 18n

type ChainState = {
  counter: bigint
  status: readonly [boolean, boolean, bigint, bigint]
  owner: Address
  approvedAll: boolean
  approved: Address
  balance: bigint
  allowance: bigint
}

function chain(overrides: Partial<ChainState> = {}): ChainReader {
  const s: ChainState = {
    counter: 0n,
    status: [false, false, 0n, 0n],
    owner: seller.address,
    approvedAll: true,
    approved: zeroAddress,
    balance: 10n * ONE,
    allowance: 10n * ONE,
    ...overrides,
  }
  const values: Record<string, unknown> = {
    getCounter: s.counter,
    getOrderStatus: s.status,
    ownerOf: s.owner,
    isApprovedForAll: s.approvedAll,
    getApproved: s.approved,
    balanceOf: s.balance,
    allowance: s.allowance,
  }
  return {
    readContract: vi.fn(async ({ functionName }: { functionName: string }) => values[functionName]) as unknown as ChainReader["readContract"],
    verifyTypedData: ((args: Parameters<typeof verifyTypedData>[0]) => verifyTypedData(args)) as ChainReader["verifyTypedData"],
  }
}

function store(feeConfig: typeof fee | null = fee) {
  const rows: OrderRow[] = []
  const s: OrderStore = {
    feeConfig: async () => feeConfig,
    save: async (row) => {
      rows.push(row)
      return "row-id"
    },
  }
  return { s, rows }
}

const sign = (c: OrderComponents, account = seller) => account.signTypedData(orderTypedData(c, CHAIN, SEAPORT_1_6_ADDRESS))
const listing = () => buildListing({ ...times, fee, seller: seller.address, collection: COLLECTION, tokenId: 7n, price: ONE })

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toBeInstanceOf(OrderValidationError)
  await expect(p).rejects.toMatchObject({ code })
}

describe("serialize", () => {
  it("round-trips components through JSON exactly", () => {
    const c = buildCollectionOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, currency: WHYPE, pricePerToken: 123_456_789_012_345_678_901n, quantity: 3n })
    const json = JSON.parse(JSON.stringify(serializeOrderComponents(c)))
    expect(orderHash(parseOrderComponents(json))).toBe(orderHash(c))
  })

  it("rejects malformed input", () => {
    const json = serializeOrderComponents(listing())
    expect(() => parseOrderComponents(null)).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, offerer: "0x123" })).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, salt: "1.5" })).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, counter: 1e30 })).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, offer: [] })).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, zoneHash: "0x00" })).toThrow(OrderValidationError)
    expect(() => parseOrderComponents({ ...json, startTime: (1n << 256n).toString() })).toThrow(OrderValidationError)
  })
})

describe("submitOrder", () => {
  it("stores a valid listing with the row the database expects", async () => {
    const c = listing()
    const { s, rows } = store()
    const res = await submitOrder({ chainId: CHAIN, components: c, signature: await sign(c) }, { client: chain(), store: s, now: NOW })
    expect(res.id).toBe("row-id")
    expect(res.orderHash).toBe(orderHash(c))
    expect(rows[0]).toMatchObject({
      chain_id: CHAIN,
      kind: "listing",
      token_id: "7",
      price: ONE.toString(),
      fee_amount: (ONE / 100n).toString(),
      currency: zeroAddress,
      quantity: 1,
      counter: "0",
      end_time: times.endTime.toString(),
    })
    expect(orderHash(parseOrderComponents(rows[0].components))).toBe(orderHash(c))
  })

  it("accepts a single-token approval instead of approval for all", async () => {
    const c = listing()
    const { s } = store()
    await expect(
      submitOrder({ chainId: CHAIN, components: c, signature: await sign(c) }, { client: chain({ approvedAll: false, approved: SEAPORT_1_6_ADDRESS }), store: s, now: NOW }),
    ).resolves.toMatchObject({ id: "row-id" })
  })

  it("rejects listings the chain says cannot be filled", async () => {
    const c = listing()
    const sig = await sign(c)
    const run = (state: Partial<ChainState>) => submitOrder({ chainId: CHAIN, components: c, signature: sig }, { client: chain(state), store: store().s, now: NOW })
    await expectCode(run({ owner: bidder.address }), "owner")
    await expectCode(run({ approvedAll: false }), "approval")
    await expectCode(run({ counter: 1n }), "counter")
    await expectCode(run({ status: [true, true, 0n, 0n] }), "cancelled")
    await expectCode(run({ status: [true, false, 1n, 1n] }), "filled")
  })

  it("rejects a bad signature, a closed chain and an unsupported chain", async () => {
    const c = listing()
    await expectCode(submitOrder({ chainId: CHAIN, components: c, signature: await sign(c, bidder) }, { client: chain(), store: store().s, now: NOW }), "signature")
    await expectCode(submitOrder({ chainId: CHAIN, components: c, signature: await sign(c) }, { client: chain(), store: store(null).s, now: NOW }), "chain")
    await expectCode(submitOrder({ chainId: 1, components: c, signature: "0x" as Hex }, { client: chain(), store: store().s, now: NOW }), "chain")
  })

  it("rejects a fee below the one in force", async () => {
    const c = listing()
    const { s } = store({ feeBps: 200, feeRecipient: SAFE })
    await expectCode(submitOrder({ chainId: CHAIN, components: c, signature: await sign(c) }, { client: chain(), store: s, now: NOW }), "fee")
  })

  it("checks the bidder's WHYPE balance and allowance for offers", async () => {
    const c = buildTokenOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, tokenId: 7n, currency: WHYPE, price: ONE })
    const sig = await sign(c, bidder)
    const run = (state: Partial<ChainState>) => submitOrder({ chainId: CHAIN, components: c, signature: sig }, { client: chain(state), store: store().s, now: NOW })
    await expect(run({})).resolves.toMatchObject({ order: { kind: "token_offer" } })
    await expectCode(run({ balance: ONE - 1n }), "balance")
    await expectCode(run({ allowance: ONE - 1n }), "allowance")
  })

  it("stores collection offers per token with their quantity", async () => {
    const c = buildCollectionOffer({ ...times, fee, bidder: bidder.address, collection: COLLECTION, currency: WHYPE, pricePerToken: ONE, quantity: 3n })
    const { s, rows } = store()
    await submitOrder({ chainId: CHAIN, components: c, signature: await sign(c, bidder) }, { client: chain({ balance: ONE }), store: s, now: NOW })
    expect(rows[0]).toMatchObject({ kind: "collection_offer", token_id: null, quantity: 3, price: ONE.toString(), fee_amount: (ONE / 100n).toString(), currency: WHYPE })
  })
})
