// lib/chains.ts
// Single source for the chains the app supports and their explorer base URLs.
// The app is Sepolia-only. Elysium stays defined below, but out
// of SUPPORTED_CHAINS, as the documented multi-chain path: re-adding it means
// adding it to SUPPORTED_CHAINS, a transport in components/AppShell.tsx, and its
// addresses in @marketplace/contracts.
import { defineChain } from "viem"
import { sepolia } from "wagmi/chains"

/** Canonical Elysium testnet (Kinetiq) public RPC endpoint. */
export const ELYSIUM_RPC_URL = "https://testnet-rpc.elysium.kinetiq.xyz"

/**
 * Elysium testnet (Kinetiq) — Arbitrum Orbit (Nitro/ArbOS) L2 settling to HyperEVM.
 * Not in viem/wagmi's built-in chain list, so it's defined manually here.
 * NOT currently supported by the web app (not in SUPPORTED_CHAINS).
 */
export const elysium = defineChain({
  id: 99801,
  name: "Elysium Testnet (Kinetiq)",
  nativeCurrency: {
    name: "HYPE",
    symbol: "HYPE",
    decimals: 18,
  },
  rpcUrls: {
    default: { http: [ELYSIUM_RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: "Elysium Explorer",
      url: "https://elysium.kinetiq.xyz/testnet-explorer",
    },
  },
  testnet: true,
})

/** All chains the app connects to. Sepolia only; see the header comment. */
export const SUPPORTED_CHAINS = [sepolia] as const
export const SUPPORTED_CHAIN_IDS: number[] = SUPPORTED_CHAINS.map((c) => c.id)

/** The chain the app defaults to when none/an unsupported one is connected. */
export const CHAIN_ID = sepolia.id

/**
 * Native currency (name, symbol, decimals) of a supported chain, read from its
 * chain config: never hard-code a symbol in the UI. Unknown/unsupported ids,
 * or none, resolve to the app's chain (CHAIN_ID). Pure, so it works in server
 * and client components alike; it deliberately ignores the wallet's chain
 * (see lib/chainGuard.ts).
 */
export function nativeCurrency(chainId: number = CHAIN_ID) {
  const chain = SUPPORTED_CHAINS.find((c) => c.id === chainId) ?? SUPPORTED_CHAINS.find((c) => c.id === CHAIN_ID)!
  return chain.nativeCurrency
}

/** Another public node per chain, three times faster than the one viem uses by default and with room for more calls. */
export const BACKUP_RPC_URLS: Record<number, string> = {
  [sepolia.id]: "https://ethereum-sepolia-rpc.publicnode.com",
}

/** Explorer base URL per chain id. */
export const EXPLORER_URLS: Record<number, string> = {
  [sepolia.id]: "https://sepolia.etherscan.io",
  [elysium.id]: "https://elysium.kinetiq.xyz/testnet-explorer",
}

const explorerBaseUrl = (chainId: number = CHAIN_ID) => EXPLORER_URLS[chainId] ?? EXPLORER_URLS[CHAIN_ID]

export const explorerTxUrl = (hash: string, chainId?: number) => `${explorerBaseUrl(chainId)}/tx/${hash}`
export const explorerAddressUrl = (address: string, chainId?: number) => `${explorerBaseUrl(chainId)}/address/${address}`
export const explorerTokenUrl = (address: string, chainId?: number) => `${explorerBaseUrl(chainId)}/token/${address}`
export const explorerTokenInstanceUrl = (address: string, tokenId: string, chainId?: number) =>
  `${explorerBaseUrl(chainId)}/token/${address}?a=${tokenId}`

