// Server-side checks before an order is stored in the order book. A stored
// order counts for the floor, so anything that could fake a price, skip the
// fee or fail on-chain is rejected here.

import { isAddressEqual, verifyTypedData, zeroAddress, zeroHash, type Address, type Hex, type PublicClient } from "viem"
import { SEAPORT_NO_CONDUIT_KEY } from "@marketplace/shared"
import { orderTypedData } from "./eip712"
import { feeFor } from "./fees"
import { ItemType, OrderType, type ConsiderationItem, type OrderComponents, type OrderKind } from "./types"

export type OrderRules = {
  chainId: number
  seaport: Address
  /** Wrapped native token accepted for offers (WHYPE). */
  currency: Address
  /** The fee currently in force; orders must pay at least this. */
  feeBps: number
  feeRecipient: Address
  /** Current unix time in seconds. */
  now: bigint
  /** Longest allowed order lifetime, in seconds (default 180 days). */
  maxDurationSeconds?: bigint
}

export type ValidatedOrder = {
  kind: OrderKind
  offerer: Address
  collection: Address
  /** null for collection offers. */
  tokenId: bigint | null
  /** Listing: total price. Offers: price per token. */
  price: bigint
  quantity: bigint
  fee: bigint
  royalty: bigint
}

export class OrderValidationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "OrderValidationError"
  }
}

const DEFAULT_MAX_DURATION = 180n * 24n * 60n * 60n

function fail(code: string, message: string): never {
  throw new OrderValidationError(code, message)
}

function sameAddress(a: Address, b: Address): boolean {
  return isAddressEqual(a, b)
}

/** Structure, price and fee checks. Does not check the signature or chain state. */
export function validateOrderShape(c: OrderComponents, rules: OrderRules): ValidatedOrder {
  if (!sameAddress(c.zone, zeroAddress) || c.zoneHash !== zeroHash) fail("zone", "orders must have no zone")
  if (c.conduitKey !== SEAPORT_NO_CONDUIT_KEY) fail("conduit", "orders must use no conduit")
  if (c.endTime <= rules.now) fail("expired", "order already expired")
  if (c.endTime <= c.startTime) fail("times", "endTime must be after startTime")
  if (c.endTime - c.startTime > (rules.maxDurationSeconds ?? DEFAULT_MAX_DURATION)) fail("duration", "order lasts too long")
  for (const i of [...c.offer, ...c.consideration]) {
    if (i.startAmount !== i.endAmount) fail("amounts", "prices must be fixed (startAmount == endAmount)")
    if (i.endAmount <= 0n) fail("amounts", "item amounts must be positive")
  }
  if (c.offer.length !== 1) fail("offer", "orders must offer exactly one item")

  const offered = c.offer[0]
  if (offered.itemType === ItemType.ERC721) return validateListing(c, rules)
  if (offered.itemType === ItemType.ERC20) return validateOffer(c, rules)
  return fail("offer", "unsupported offer item")
}

function payments(items: ConsiderationItem[], itemType: number, token: Address) {
  const paid = items.filter((i) => i.itemType === itemType && sameAddress(i.token, token) && i.identifierOrCriteria === 0n)
  return paid
}

/** Splits the payment items into fee, royalty (everything that is not the fee or the payee) and the rest. */
function feeAndRoyalty(paid: ConsiderationItem[], payee: Address | null, rules: OrderRules) {
  const feeItems = paid.filter((i) => sameAddress(i.recipient, rules.feeRecipient))
  if (feeItems.length > 1) fail("fee", "fee must be a single item")
  const fee = feeItems[0]?.endAmount ?? 0n
  const royaltyItems = paid.filter((i) => !sameAddress(i.recipient, rules.feeRecipient) && (payee === null || !sameAddress(i.recipient, payee)))
  if (royaltyItems.length > 1) fail("royalty", "at most one royalty item")
  return { fee, royalty: royaltyItems[0]?.endAmount ?? 0n }
}

function validateListing(c: OrderComponents, rules: OrderRules): ValidatedOrder {
  const nft = c.offer[0]
  if (nft.endAmount !== 1n) fail("offer", "ERC-721 amount must be 1")
  if (c.orderType !== OrderType.FULL_OPEN) fail("order_type", "listings must be FULL_OPEN")

  const paid = payments(c.consideration, ItemType.NATIVE, zeroAddress)
  if (paid.length !== c.consideration.length) fail("currency", "listings are paid in the native token only")
  const sellerItems = paid.filter((i) => sameAddress(i.recipient, c.offerer))
  if (sellerItems.length !== 1 || c.consideration[0] !== sellerItems[0]) fail("seller", "the first item must pay the seller")

  const price = paid.reduce((s, i) => s + i.endAmount, 0n)
  const { fee, royalty } = feeAndRoyalty(paid, c.offerer, rules)
  if (fee < feeFor(price, rules.feeBps)) fail("fee", `fee below the required ${rules.feeBps} bps`)

  return { kind: "listing", offerer: c.offerer, collection: nft.token, tokenId: nft.identifierOrCriteria, price, quantity: 1n, fee, royalty }
}

function validateOffer(c: OrderComponents, rules: OrderRules): ValidatedOrder {
  const money = c.offer[0]
  if (!sameAddress(money.token, rules.currency)) fail("currency", "offers must be in the wrapped native token")

  const wanted = c.consideration[0]
  if (!wanted || !sameAddress(wanted.recipient, c.offerer)) fail("consideration", "the first item must deliver the token to the bidder")
  const rest = c.consideration.slice(1)
  const paid = payments(rest, ItemType.ERC20, rules.currency)
  if (paid.length !== rest.length) fail("currency", "fee and royalty must be in the offer currency")
  const { fee, royalty } = feeAndRoyalty(paid, null, rules)

  if (wanted.itemType === ItemType.ERC721) {
    if (wanted.endAmount !== 1n) fail("consideration", "ERC-721 amount must be 1")
    if (c.orderType !== OrderType.FULL_OPEN) fail("order_type", "token offers must be FULL_OPEN")
    if (fee < feeFor(money.endAmount, rules.feeBps)) fail("fee", `fee below the required ${rules.feeBps} bps`)
    if (fee + royalty >= money.endAmount) fail("amounts", "fee and royalty exceed the offer")
    return { kind: "token_offer", offerer: c.offerer, collection: wanted.token, tokenId: wanted.identifierOrCriteria, price: money.endAmount, quantity: 1n, fee, royalty }
  }

  if (wanted.itemType === ItemType.ERC721_WITH_CRITERIA) {
    if (wanted.identifierOrCriteria !== 0n) fail("criteria", "only whole-collection offers are supported")
    const q = wanted.endAmount
    const expectedType = q > 1n ? OrderType.PARTIAL_OPEN : OrderType.FULL_OPEN
    if (c.orderType !== expectedType) fail("order_type", "collection offers with quantity > 1 must be PARTIAL_OPEN")
    for (const i of [money, ...paid]) {
      if (i.endAmount % q !== 0n) fail("amounts", "amounts must divide evenly by the quantity")
    }
    const pricePerToken = money.endAmount / q
    if (fee / q < feeFor(pricePerToken, rules.feeBps)) fail("fee", `fee below the required ${rules.feeBps} bps`)
    if (fee + royalty >= money.endAmount) fail("amounts", "fee and royalty exceed the offer")
    return { kind: "collection_offer", offerer: c.offerer, collection: wanted.token, tokenId: null, price: pricePerToken, quantity: q, fee: fee / q, royalty: royalty / q }
  }

  return fail("consideration", "unsupported consideration item")
}

/**
 * Checks the offerer's signature. With a client it also accepts smart-contract
 * wallets (EIP-1271 / EIP-6492); without one it accepts EOA signatures only.
 */
export async function verifyOrderSignature(
  c: OrderComponents,
  signature: Hex,
  rules: Pick<OrderRules, "chainId" | "seaport">,
  client?: Pick<PublicClient, "verifyTypedData">,
): Promise<boolean> {
  const typed = orderTypedData(c, rules.chainId, rules.seaport)
  if (client) return client.verifyTypedData({ address: c.offerer, signature, ...typed })
  return verifyTypedData({ address: c.offerer, signature, ...typed })
}

/** Shape, fee and signature checks in one call. */
export async function validateOrder(
  c: OrderComponents,
  signature: Hex,
  rules: OrderRules,
  client?: Pick<PublicClient, "verifyTypedData">,
): Promise<ValidatedOrder> {
  const validated = validateOrderShape(c, rules)
  if (!(await verifyOrderSignature(c, signature, rules, client))) fail("signature", "signature does not match the offerer")
  return validated
}
