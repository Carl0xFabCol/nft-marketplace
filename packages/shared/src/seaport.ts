// ─────────────────────────────────────────────────────────────────────────────
// Seaport 1.6: the order engine Hypermarket uses on Elysium (and later HyperEVM).
//
// Seaport is deployed by OpenSea at the same address on every chain it
// supports. Addresses below were read on-chain on 2026-12-15 and are asserted
// by the Foundry fork test (packages/contracts/foundry/test/fork).
// ─────────────────────────────────────────────────────────────────────────────

import { CHAIN_IDS } from "./constants"

/** Canonical Seaport 1.6 address (same on every chain where it is deployed). */
export const SEAPORT_1_6_ADDRESS = "0x0000000000000068F116a894984e2DB1123eB395" as const

/** Canonical Seaport ConduitController, as reported by Seaport's information(). */
export const SEAPORT_CONDUIT_CONTROLLER_ADDRESS = "0x00000000F9490004C11Cef243f5400493c00Ad63" as const

/** Seaport version string returned by information() on the canonical deployment. */
export const SEAPORT_VERSION = "1.6" as const

/**
 * No conduit: users approve Seaport itself (OpenSea's conduit is not deployed
 * on Elysium). Seaport treats a zero conduit key as "transfer directly".
 */
export const SEAPORT_NO_CONDUIT_KEY = "0x0000000000000000000000000000000000000000000000000000000000000000" as const

export type SeaportChainConfig = {
  /** Seaport 1.6 address on this chain. */
  seaport: `0x${string}`
  /** Wrapped native token used for offers (WHYPE on Elysium). */
  wrappedNative: `0x${string}`
  wrappedNativeSymbol: string
  /** Public RPC used when no private endpoint is configured. */
  publicRpcUrl: string
}

/**
 * Chains where Hypermarket trades through Seaport. Elysium testnet is absent
 * until Seaport is deployed there (packages/contracts/scripts/seaport,
 * checked empty 2026-12-16). Sepolia has the canonical Seaport 1.6 and
 * ConduitController (checked on-chain 2026-12-16) and is the Seaport testnet.
 */
export const SEAPORT_CHAINS: Readonly<Partial<Record<number, SeaportChainConfig>>> = {
  [CHAIN_IDS.ELYSIUM_MAINNET]: {
    seaport: SEAPORT_1_6_ADDRESS,
    wrappedNative: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81",
    wrappedNativeSymbol: "WHYPE",
    publicRpcUrl: "https://rpc.elysium.kinetiq.xyz",
  },
  [CHAIN_IDS.SEPOLIA]: {
    seaport: SEAPORT_1_6_ADDRESS,
    // WETH9 used by OpenSea on Sepolia.
    wrappedNative: "0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9",
    wrappedNativeSymbol: "WETH",
    publicRpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
  },
}

/** Seaport config for a chain, or throws (no silent fallback to another chain). */
export function getSeaportChainConfig(chainId: number): SeaportChainConfig {
  const config = SEAPORT_CHAINS[chainId]
  if (!config) {
    throw new Error(`Seaport is not configured for chain ${chainId} (configured: ${Object.keys(SEAPORT_CHAINS).join(", ")})`)
  }
  return config
}
