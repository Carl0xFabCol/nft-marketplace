import type { Address } from "viem"
import { getContractAddresses } from "./addresses"

// ─────────────────────────────────────────────────────────────────────────────
// Public demo collection (FINAL_PLAN B4)
//
// "Hypermarket Demo" (HMDEMO): created through LaunchPad by
// foundry/script/CreateDemoCollection.s.sol, with a free, open-ended public mint.
// Deployment records only hold the marketplace stack, so the demo address
// is added here by hand after the script runs (FINAL_PLAN C5).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Demo collection address keyed by chain ID.
 *
 * Sepolia (11155111): created by CreateDemoCollection on 2026-12-10 (FINAL_PLAN
 * C5), tx 0xf21308f2d7ea11b120cac1db8712231370241a4bd741dd202c3d601214aca4e2.
 * Any other chain has no demo, and the web shows its "not deployed" state.
 */
export const DEMO_COLLECTION_ADDRESSES: Record<number, Address> = {
  11155111: "0x90C940286c81626d0e10c54AE918D207940523b2",
}

/**
 * The demo collection on `chainId`, or `undefined` (fail closed). Also
 * `undefined` when the chain has no marketplace deployment. A demo whose
 * NFTs cannot be listed, bid on or bought is worse than no demo.
 */
export function getDemoCollectionAddress(chainId: number): Address | undefined {
  if (!getContractAddresses(chainId)) return undefined
  return Object.prototype.hasOwnProperty.call(DEMO_COLLECTION_ADDRESSES, chainId) ? DEMO_COLLECTION_ADDRESSES[chainId] : undefined
}
