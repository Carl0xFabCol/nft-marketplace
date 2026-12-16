// Reading Seaport's OrderFulfilled event: who sold which token to whom, for
// how much. Shared by the indexer and the fork tests.

import type { Address, Hex } from "viem"
import { ItemType } from "./types"

export type SpentItem = { itemType: number; token: Address; identifier: bigint; amount: bigint }
export type ReceivedItem = SpentItem & { recipient: Address }

export type OrderFulfilledArgs = {
  orderHash: Hex
  offerer: Address
  zone: Address
  recipient: Address
  offer: readonly SpentItem[]
  consideration: readonly ReceivedItem[]
}

export type Fulfillment = {
  collection: Address
  tokenId: bigint
  seller: Address
  buyer: Address
  /** Gross price of this fill, in the payment currency. */
  price: bigint
  /** NFTs moved by this fill (filled units of the order). */
  units: bigint
}

const isNft = (i: SpentItem) => i.itemType === ItemType.ERC721 || i.itemType === ItemType.ERC721_WITH_CRITERIA
const isPayment = (i: SpentItem) => i.itemType === ItemType.NATIVE || i.itemType === ItemType.ERC20

/**
 * Reads who sold what for how much from an OrderFulfilled.
 * Listing: the offerer gives the NFT and receives the payments.
 * Offer: the offerer gives the payment and receives the NFT; the fulfiller
 * (recipient of the offer items) is the seller.
 * Returns null for shapes Hypermarket never creates.
 */
export function describeFulfillment(a: OrderFulfilledArgs): Fulfillment | null {
  const offeredNfts = a.offer.filter(isNft)
  if (offeredNfts.length > 0) {
    const nft = offeredNfts[0]
    const price = a.consideration.filter(isPayment).reduce((s, i) => s + i.amount, 0n)
    return { collection: nft.token, tokenId: nft.identifier, seller: a.offerer, buyer: a.recipient, price, units: BigInt(offeredNfts.length) }
  }
  const wantedNfts = a.consideration.filter(isNft)
  if (wantedNfts.length > 0) {
    const nft = wantedNfts[0]
    const price = a.offer.filter(isPayment).reduce((s, i) => s + i.amount, 0n)
    return { collection: nft.token, tokenId: nft.identifier, seller: a.recipient, buyer: a.offerer, price, units: BigInt(wantedNfts.length) }
  }
  return null
}

