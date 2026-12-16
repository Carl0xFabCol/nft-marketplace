// Seaport 1.6 order types, mirroring ProjectOpenSea/seaport-types
// (ConsiderationStructs.sol / ConsiderationEnums.sol). Amounts are exact wei
// (bigint) everywhere; never convert them to Number.

import type { Address, Hex } from "viem"

export const ItemType = {
  NATIVE: 0,
  ERC20: 1,
  ERC721: 2,
  ERC1155: 3,
  ERC721_WITH_CRITERIA: 4,
  ERC1155_WITH_CRITERIA: 5,
} as const
export type ItemType = (typeof ItemType)[keyof typeof ItemType]

export const OrderType = {
  FULL_OPEN: 0,
  PARTIAL_OPEN: 1,
  FULL_RESTRICTED: 2,
  PARTIAL_RESTRICTED: 3,
  CONTRACT: 4,
} as const
export type OrderType = (typeof OrderType)[keyof typeof OrderType]

export type OfferItem = {
  itemType: ItemType
  token: Address
  identifierOrCriteria: bigint
  startAmount: bigint
  endAmount: bigint
}

export type ConsiderationItem = OfferItem & {
  recipient: Address
}

/** What the offerer signs (EIP-712 primary type "OrderComponents"). */
export type OrderComponents = {
  offerer: Address
  zone: Address
  offer: OfferItem[]
  consideration: ConsiderationItem[]
  orderType: OrderType
  startTime: bigint
  endTime: bigint
  zoneHash: Hex
  salt: bigint
  conduitKey: Hex
  counter: bigint
}

/** What fulfillOrder takes: the components minus counter, plus the original consideration count. */
export type OrderParameters = Omit<OrderComponents, "counter"> & {
  totalOriginalConsiderationItems: bigint
}

export type SignedOrder = {
  parameters: OrderParameters
  signature: Hex
}

/** Kinds of order Hypermarket creates. */
export type OrderKind = "listing" | "token_offer" | "collection_offer"
