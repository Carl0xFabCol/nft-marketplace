// ─────────────────────────────────────────────────────────────────────────────
// Shared constants used across apps/web and apps/indexer.
// NEVER duplicate these — import from "@marketplace/shared/constants" instead.
// ─────────────────────────────────────────────────────────────────────────────

/** Supported chain IDs */
export const CHAIN_IDS = {
  /** Elysium testnet (Kinetiq). Kept under its historical name. */
  ELYSIUM: 99801,
  /** Elysium mainnet (Kinetiq): Arbitrum Orbit L2 settling to HyperEVM, gas in HYPE. */
  ELYSIUM_MAINNET: 99901,
  SEPOLIA: 11155111,
  MAINNET: 1,
} as const

export type ChainId = (typeof CHAIN_IDS)[keyof typeof CHAIN_IDS]

/**
 * The product chain: the one the web app shows and writes to (FINAL_PLAN B1).
 * Must equal `DEFAULT_ADDRESSES_CHAIN_ID` in @marketplace/contracts
 * (validate:integration check (f)).
 */
export const DEFAULT_CHAIN_ID: ChainId = CHAIN_IDS.SEPOLIA

/**
 * Chains an indexer process may be configured for (CHAIN_ID). Elysium testnet
 * and mainnet are supported for the indexer and CI; the web app itself is
 * Sepolia-only until the Seaport migration (apps/web/lib/chains.ts).
 */
export const SUPPORTED_CHAIN_IDS: ChainId[] = [CHAIN_IDS.SEPOLIA, CHAIN_IDS.ELYSIUM, CHAIN_IDS.ELYSIUM_MAINNET]

/** ERC721 zero address — used to filter burned/null tokens */
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const
