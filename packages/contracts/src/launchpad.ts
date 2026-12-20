import type { Address } from "viem"
import { getContractAddresses } from "./addresses"

// ─────────────────────────────────────────────────────────────────────────────
// LaunchPad per chain
//
// Legacy chains carry LAUNCHPAD inside their marketplace address map. Seaport
// chains (Elysium mainnet) have no marketplace contracts, only a standalone
// LaunchPad (core = address(0)) deployed by
// foundry/script/DeployLaunchPadSeaport.s.sol and recorded here by hand,
// together with the block it was deployed at (the indexer starts there).
// ─────────────────────────────────────────────────────────────────────────────

export type StandaloneLaunchpad = { address: Address; deployBlock: bigint }

/** Standalone LaunchPads on Seaport chains. Empty until deployed. */
export const STANDALONE_LAUNCHPADS: Record<number, StandaloneLaunchpad> = {}

/** The LaunchPad on `chainId`, or `undefined` when none is deployed there. */
export function getLaunchpadAddress(chainId: number): Address | undefined {
  if (Object.prototype.hasOwnProperty.call(STANDALONE_LAUNCHPADS, chainId)) return STANDALONE_LAUNCHPADS[chainId].address
  return getContractAddresses(chainId)?.LAUNCHPAD
}

/** The standalone (Seaport-chain) LaunchPad on `chainId`, or `undefined`. */
export function getStandaloneLaunchpad(chainId: number): StandaloneLaunchpad | undefined {
  return Object.prototype.hasOwnProperty.call(STANDALONE_LAUNCHPADS, chainId) ? STANDALONE_LAUNCHPADS[chainId] : undefined
}
