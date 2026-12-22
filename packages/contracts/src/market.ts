import type { Address } from "viem"

// ─────────────────────────────────────────────────────────────────────────────
// MARKET, the protocol token
//
// foundry/src/MarketToken.sol (fixed supply), MarketAirdrop.sol (a daily claim)
// and Staking.sol, which pays the marketplace's fees to those who stake MARKET.
// Deployed by DeployMarketSuite and DeployStaking and recorded here by hand (they
// are not part of the marketplace deployment record).
// ─────────────────────────────────────────────────────────────────────────────

export type MarketContracts = {
  readonly token: Address
  readonly airdrop: Address
  /** Missing until DeployStaking has run on that chain. */
  readonly staking?: Address
}

export const MARKET_CONTRACTS: Record<number, MarketContracts> = {
  // foundry/deployments/market-suite-sepolia.json
  11155111: {
    token: "0x3EbA7Ae98B6223a8a4568c4Db9c11AF72368f1f8",
    airdrop: "0xC0BC47668788b6E689141bA8c1fcFa5475c33744",
  },
}

/** MARKET and its contracts on `chainId`, or `undefined` when it is not deployed there. */
export function getMarketContracts(chainId: number): MarketContracts | undefined {
  return Object.prototype.hasOwnProperty.call(MARKET_CONTRACTS, chainId) ? MARKET_CONTRACTS[chainId] : undefined
}
