// ─────────────────────────────────────────────────────────────────────────────
// Web ABIs: GENERATED from the Foundry artifacts (packages/contracts/src/abis/
// *.generated.ts via @marketplace/contracts/abis/web). Never hand-paste ABIs.
//
// The import names are kept so call sites (and test #8's table) stay stable:
//   MarketplaceABI → Marketplace router + every Core/Bids custom error
//   LaunchPadABI   → LaunchPad
//   MiColeccionABI → Hyperc (src/MERC721.sol), the launchpad collection
//   FaucetABI      → Faucet (src/Faucet.sol), the testnet faucet
//   MarketTokenABI, MarketAirdropABI, StakingABI → MARKET and its contracts
// ─────────────────────────────────────────────────────────────────────────────

export {
  MarketplaceRouterAbi as MarketplaceABI,
  LaunchPadAbi as LaunchPadABI,
  HypercAbi as MiColeccionABI,
} from "@marketplace/contracts/abis/web"
export { FaucetAbi as FaucetABI } from "@marketplace/contracts/abis/generated/faucet"
export {
  MarketTokenAbi as MarketTokenABI,
  MarketAirdropAbi as MarketAirdropABI,
  StakingAbi as StakingABI,
} from "@marketplace/contracts/abis/generated/market"
