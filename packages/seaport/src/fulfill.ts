// Turn a signed order into the contract call that fills it.

import { zeroAddress, zeroHash, type Address, type Hex } from "viem"
import { seaportAbi } from "./abi"
import { ItemType, type OrderComponents, type OrderParameters, type SignedOrder } from "./types"

export function toOrderParameters(c: OrderComponents): OrderParameters {
  const { counter: _counter, ...rest } = c
  return { ...rest, totalOriginalConsiderationItems: BigInt(c.consideration.length) }
}

export function toSignedOrder(c: OrderComponents, signature: Hex): SignedOrder {
  return { parameters: toOrderParameters(c), signature }
}

/** Native value the fulfiller must send: every native consideration item. */
export function nativeValueFor(c: OrderComponents): bigint {
  return c.consideration.filter((i) => i.itemType === ItemType.NATIVE).reduce((sum, i) => sum + i.endAmount, 0n)
}

/** Buy a listing, or accept a token offer (value is 0 for offers). */
export function fulfillOrderCall(seaport: Address, c: OrderComponents, signature: Hex) {
  return {
    address: seaport,
    abi: seaportAbi,
    functionName: "fulfillOrder" as const,
    args: [toSignedOrder(c, signature), zeroHash] as const,
    value: nativeValueFor(c),
  }
}

/** Seaport's CriteriaResolver side: 1 = consideration. */
const SIDE_CONSIDERATION = 1

/**
 * Accept a collection offer with a specific token. Fills one unit: 1/quantity
 * of a partially fillable offer, or the whole offer when quantity is 1.
 */
export function fulfillCollectionOfferCall(seaport: Address, c: OrderComponents, signature: Hex, tokenId: bigint) {
  const index = c.consideration.findIndex((i) => i.itemType === ItemType.ERC721_WITH_CRITERIA)
  if (index < 0) throw new Error("not a collection offer: no ERC721_WITH_CRITERIA consideration item")
  const quantity = c.consideration[index].endAmount
  return {
    address: seaport,
    abi: seaportAbi,
    functionName: "fulfillAdvancedOrder" as const,
    args: [
      { parameters: toOrderParameters(c), numerator: 1n, denominator: quantity, signature, extraData: "0x" as Hex },
      [{ orderIndex: 0n, side: SIDE_CONSIDERATION, index: BigInt(index), identifier: tokenId, criteriaProof: [] as Hex[] }],
      zeroHash,
      zeroAddress,
    ] as const,
    value: 0n,
  }
}

/** Cancel orders on-chain (the offerer must send it). */
export function cancelCall(seaport: Address, orders: OrderComponents[]) {
  return { address: seaport, abi: seaportAbi, functionName: "cancel" as const, args: [orders] as const }
}

/** Invalidate every open order of the sender at once. */
export function incrementCounterCall(seaport: Address) {
  return { address: seaport, abi: seaportAbi, functionName: "incrementCounter" as const, args: [] as const }
}
