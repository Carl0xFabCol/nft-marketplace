import type { Address } from "viem"

// ─────────────────────────────────────────────────────────────────────────────
// Testnet faucet (Owner sidequest S4, 2026-12-10)
//
// foundry/src/Faucet.sol: anyone funds it by sending ETH; each wallet claims
// 0.1 ETH once per 7 days. Deployed by foundry/script/DeployFaucet.s.sol and
// recorded here by hand (it is not part of the marketplace deployment record).
// ─────────────────────────────────────────────────────────────────────────────

/** Faucet address keyed by chain ID. Empty until DeployFaucet is broadcast. */
export const FAUCET_ADDRESSES: Record<number, Address> = {}

/** The faucet on `chainId`, or `undefined` when none is deployed there. */
export function getFaucetAddress(chainId: number): Address | undefined {
  return Object.prototype.hasOwnProperty.call(FAUCET_ADDRESSES, chainId) ? FAUCET_ADDRESSES[chainId] : undefined
}
