import type { Address } from "viem"

// ─────────────────────────────────────────────────────────────────────────────
// Testnet faucet (Owner sidequest S4, 2026-12-10)
//
// foundry/src/Faucet.sol: anyone funds it by sending ETH; each wallet claims
// 0.1 ETH once per 7 days. Deployed by foundry/script/DeployFaucet.s.sol and
// recorded here by hand (it is not part of the marketplace deployment record).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Faucet address keyed by chain ID.
 *
 * Sepolia (11155111): DeployFaucet on 2026-12-10, deployer 0xCF96…a53a,
 * tx 0xac93ee07ea07eb50d9285a13ed9a9574c87daad4d0cd08385cd77590629e2364
 * (block 12308601). Deployed unfunded; anyone refills it by sending ETH.
 */
export const FAUCET_ADDRESSES: Record<number, Address> = {
  11155111: "0x6c619a2124d5e36Fc878c37649617d75E00B4019",
}

/** The faucet on `chainId`, or `undefined` when none is deployed there. */
export function getFaucetAddress(chainId: number): Address | undefined {
  return Object.prototype.hasOwnProperty.call(FAUCET_ADDRESSES, chainId) ? FAUCET_ADDRESSES[chainId] : undefined
}
