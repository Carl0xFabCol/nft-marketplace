import type { Address } from "viem"

// ─────────────────────────────────────────────────────────────────────────────
// Contract addresses per chain
// This is the SINGLE SOURCE OF TRUTH for all deployed contract addresses.
// Both apps/web and apps/indexer must import from here.
// ─────────────────────────────────────────────────────────────────────────────

/** Shape of the per-chain contract address map. `LAUNCHPAD` is optional because it is only deployed on chains that run the factory. */
export type ContractAddresses = {
  readonly MARKETPLACE: Address
  readonly MARKETPLACE_BIDS: Address
  readonly MARKETPLACE_CORE: Address
  readonly LAUNCHPAD?: Address
}

/** Elysium (chain ID 99801) */
export const ELYSIUM_ADDRESSES: ContractAddresses = {
  MARKETPLACE: "0xabD5209ef11AfbBeb42ACd09baa844e913eb4bdb" as Address,
  MARKETPLACE_BIDS: "0xb6906CD5f251C442355f92E1612CDcAD1fCEb5E7" as Address,
  MARKETPLACE_CORE: "0x0726b653Bf5296FBA944263FaE162B949a2F75be" as Address,
  LAUNCHPAD: "0x2039f3b69deF8f2FfC8a0A6c1daE02CA92171A90" as Address,
}

/**
 * Address map keyed by chain ID.
 *
 * Sepolia (11155111) is deliberately absent until Phase C4: the old hand-written
 * Sepolia addresses had unknown provenance, predated the audit fixes and had no
 * LaunchPad, so they were removed (FINAL_PLAN B1). Until a verified deployment
 * record exists, Sepolia resolves to `undefined` and every consumer fails closed
 * ("not deployed" in the web, a startup error in the indexer).
 *
 * C4 adds the generated, verified entries here, e.g.
 * `{ ...GENERATED_CONTRACT_ADDRESSES, 99801: ELYSIUM_ADDRESSES }`, imported from
 * `./addresses.generated` (written by `pnpm --filter @marketplace/contracts generate:addresses`).
 */
export const CONTRACT_ADDRESSES: Record<number, ContractAddresses> = {
  99801: ELYSIUM_ADDRESSES,
}

/**
 * The project's default chain (Sepolia), equal to `DEFAULT_CHAIN_ID` in
 * @marketplace/shared. Never used as an address fallback. It has no entry in
 * CONTRACT_ADDRESSES until C4, so it resolves to `undefined` (fail closed).
 */
export const DEFAULT_ADDRESSES_CHAIN_ID = 11155111 // Sepolia

/**
 * Deployed contract addresses for `chainId`, or `undefined` when nothing is
 * deployed there (ADDR-2). There is deliberately NO fallback: a wrong chain
 * must never resolve to another chain's contracts, because these addresses
 * decide where funds go. Callers render a "switch network" state instead.
 */
export function getContractAddresses(chainId: number): ContractAddresses | undefined {
  if (!Number.isInteger(chainId)) return undefined
  return Object.prototype.hasOwnProperty.call(CONTRACT_ADDRESSES, chainId) ? CONTRACT_ADDRESSES[chainId] : undefined
}

/** Like getContractAddresses, but throws for an unknown chain (services/indexer). */
export function requireContractAddresses(chainId: number): ContractAddresses {
  const addresses = getContractAddresses(chainId)
  if (!addresses) throw new Error(`No contract addresses configured for chainId ${chainId}`)
  return addresses
}
