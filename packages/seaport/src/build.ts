// Builders for the three order kinds Hypermarket creates. Every order is open
// (no zone), uses no conduit (users approve Seaport directly) and has fixed
// prices (startAmount == endAmount).

import { zeroAddress, zeroHash, type Address } from "viem"
import { SEAPORT_NO_CONDUIT_KEY } from "@marketplace/shared"
import { splitPrice, type FeeConfig, type Royalty } from "./fees"
import { ItemType, OrderType, type ConsiderationItem, type OfferItem, type OrderComponents } from "./types"

type Common = {
  /** Unix seconds. */
  startTime: bigint
  /** Unix seconds. */
  endTime: bigint
  /** Random 256-bit salt; makes otherwise identical orders distinct. */
  salt: bigint
  /** The offerer's current Seaport counter (getCounter). */
  counter: bigint
  fee: FeeConfig
  /** Optional creator royalty. Royalties are optional on Hypermarket. */
  royalty?: Royalty | null
}

export type ListingInput = Common & {
  seller: Address
  collection: Address
  tokenId: bigint
  /** Total price the buyer pays, in wei of the native token (HYPE). */
  price: bigint
}

export type TokenOfferInput = Common & {
  bidder: Address
  collection: Address
  tokenId: bigint
  /** Wrapped native token the offer is paid in (WHYPE on Elysium). */
  currency: Address
  /** Total the bidder pays for the token. */
  price: bigint
}

export type CollectionOfferInput = Common & {
  bidder: Address
  collection: Address
  currency: Address
  /** Price per token. */
  pricePerToken: bigint
  /** How many tokens the offer buys (one per fill). */
  quantity: bigint
}

function assertTimes(startTime: bigint, endTime: bigint): void {
  if (startTime < 0n || endTime <= startTime) throw new RangeError("endTime must be after startTime")
}

function item(itemType: OfferItem["itemType"], token: Address, identifierOrCriteria: bigint, amount: bigint): OfferItem {
  return { itemType, token, identifierOrCriteria, startAmount: amount, endAmount: amount }
}

function payTo(itemType: ConsiderationItem["itemType"], token: Address, amount: bigint, recipient: Address): ConsiderationItem {
  return { ...item(itemType, token, 0n, amount), recipient }
}

/** Fee and royalty items, skipping zero amounts (Seaport rejects zero-amount items). */
function feeItems(itemType: ConsiderationItem["itemType"], token: Address, fee: bigint, feeRecipient: Address, royalty: bigint, royaltyRecipient?: Address) {
  const items: ConsiderationItem[] = []
  if (fee > 0n) items.push(payTo(itemType, token, fee, feeRecipient))
  if (royalty > 0n && royaltyRecipient) items.push(payTo(itemType, token, royalty, royaltyRecipient))
  return items
}

function components(offerer: Address, offer: OfferItem[], consideration: ConsiderationItem[], orderType: OrderComponents["orderType"], c: Common): OrderComponents {
  assertTimes(c.startTime, c.endTime)
  return {
    offerer,
    zone: zeroAddress,
    offer,
    consideration,
    orderType,
    startTime: c.startTime,
    endTime: c.endTime,
    zoneHash: zeroHash,
    salt: c.salt,
    conduitKey: SEAPORT_NO_CONDUIT_KEY,
    counter: c.counter,
  }
}

/** A seller lists one ERC-721 token for a fixed price in the native token. */
export function buildListing(input: ListingInput): OrderComponents {
  const split = splitPrice(input.price, input.fee.feeBps, input.royalty)
  return components(
    input.seller,
    [item(ItemType.ERC721, input.collection, input.tokenId, 1n)],
    [
      payTo(ItemType.NATIVE, zeroAddress, split.sellerProceeds, input.seller),
      ...feeItems(ItemType.NATIVE, zeroAddress, split.fee, input.fee.feeRecipient, split.royalty, input.royalty?.recipient),
    ],
    OrderType.FULL_OPEN,
    input,
  )
}

/**
 * A bidder offers wrapped native tokens for one specific token. The seller who
 * accepts receives the price and pays the fee and royalty out of it, so the
 * seller must have approved the currency to Seaport.
 */
export function buildTokenOffer(input: TokenOfferInput): OrderComponents {
  const split = splitPrice(input.price, input.fee.feeBps, input.royalty)
  return components(
    input.bidder,
    [item(ItemType.ERC20, input.currency, 0n, input.price)],
    [
      { ...item(ItemType.ERC721, input.collection, input.tokenId, 1n), recipient: input.bidder },
      ...feeItems(ItemType.ERC20, input.currency, split.fee, input.fee.feeRecipient, split.royalty, input.royalty?.recipient),
    ],
    OrderType.FULL_OPEN,
    input,
  )
}

/**
 * A bidder offers wrapped native tokens for any token of a collection
 * (criteria 0 = any identifier). With quantity > 1 the order is partially
 * fillable: each fill of 1/quantity buys one token. The royalty, if any, is
 * per token.
 */
export function buildCollectionOffer(input: CollectionOfferInput): OrderComponents {
  if (input.quantity < 1n) throw new RangeError("quantity must be at least 1")
  const split = splitPrice(input.pricePerToken, input.fee.feeBps, input.royalty)
  const q = input.quantity
  return components(
    input.bidder,
    [item(ItemType.ERC20, input.currency, 0n, input.pricePerToken * q)],
    [
      { ...item(ItemType.ERC721_WITH_CRITERIA, input.collection, 0n, q), recipient: input.bidder },
      ...feeItems(ItemType.ERC20, input.currency, split.fee * q, input.fee.feeRecipient, split.royalty * q, input.royalty?.recipient),
    ],
    q > 1n ? OrderType.PARTIAL_OPEN : OrderType.FULL_OPEN,
    input,
  )
}

/** A random 256-bit salt from the platform CSPRNG. */
export function randomSalt(): bigint {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  return BigInt("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""))
}
