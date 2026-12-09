// lib/demoCollection.ts
// Resolves the public demo collection (FINAL_PLAN B4) for the app's data chain.

import type { Address } from "viem"
import { getDemoCollectionAddress } from "@marketplace/contracts"
import { chainLabel } from "@/lib/chainGuard"

export type DemoCollectionState = { status: "live"; address: Address } | { status: "not-deployed"; chainName: string }

/** Fails closed: no marketplace or no demo on `chainId` → "not-deployed". */
export function demoCollectionState(chainId: number): DemoCollectionState {
  const address = getDemoCollectionAddress(chainId)
  return address ? { status: "live", address } : { status: "not-deployed", chainName: chainLabel(chainId) }
}

/** True when `contractAddress` is the live demo (case-insensitive), so the grid can skip it. */
export function isDemoCollection(state: DemoCollectionState, contractAddress: string): boolean {
  return state.status === "live" && state.address.toLowerCase() === contractAddress.toLowerCase()
}
