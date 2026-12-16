// EIP-712 domain and types for Seaport 1.6 orders, plus local order hashing.

import { hashStruct, hashTypedData, type Address, type Hex, type TypedDataDomain } from "viem"
import { SEAPORT_VERSION } from "@marketplace/shared"
import type { OrderComponents } from "./types"

export const SEAPORT_EIP712_TYPES = {
  OrderComponents: [
    { name: "offerer", type: "address" },
    { name: "zone", type: "address" },
    { name: "offer", type: "OfferItem[]" },
    { name: "consideration", type: "ConsiderationItem[]" },
    { name: "orderType", type: "uint8" },
    { name: "startTime", type: "uint256" },
    { name: "endTime", type: "uint256" },
    { name: "zoneHash", type: "bytes32" },
    { name: "salt", type: "uint256" },
    { name: "conduitKey", type: "bytes32" },
    { name: "counter", type: "uint256" },
  ],
  OfferItem: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifierOrCriteria", type: "uint256" },
    { name: "startAmount", type: "uint256" },
    { name: "endAmount", type: "uint256" },
  ],
  ConsiderationItem: [
    { name: "itemType", type: "uint8" },
    { name: "token", type: "address" },
    { name: "identifierOrCriteria", type: "uint256" },
    { name: "startAmount", type: "uint256" },
    { name: "endAmount", type: "uint256" },
    { name: "recipient", type: "address" },
  ],
} as const

export function seaportDomain(chainId: number, seaport: Address): TypedDataDomain {
  return { name: "Seaport", version: SEAPORT_VERSION, chainId, verifyingContract: seaport }
}

/** The order hash Seaport's getOrderHash returns (EIP-712 struct hash, no domain). */
export function orderHash(components: OrderComponents): Hex {
  return hashStruct({ data: components, primaryType: "OrderComponents", types: SEAPORT_EIP712_TYPES })
}

/** The digest the offerer signs: keccak256("\x19\x01" || domainSeparator || orderHash). */
export function orderDigest(components: OrderComponents, chainId: number, seaport: Address): Hex {
  return hashTypedData({
    domain: seaportDomain(chainId, seaport),
    types: SEAPORT_EIP712_TYPES,
    primaryType: "OrderComponents",
    message: components,
  })
}

/** Arguments for a wallet's signTypedData (viem/wagmi). */
export function orderTypedData(components: OrderComponents, chainId: number, seaport: Address) {
  return {
    domain: seaportDomain(chainId, seaport),
    types: SEAPORT_EIP712_TYPES,
    primaryType: "OrderComponents" as const,
    message: components,
  }
}
