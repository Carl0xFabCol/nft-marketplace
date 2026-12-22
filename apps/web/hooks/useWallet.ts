"use client"

import { useSyncExternalStore } from "react"
import { useConnection } from "wagmi"

const NO_WALLET = { address: undefined, chainId: undefined, isConnected: false } as const
const subscribe = () => () => {}

/**
 * The connected wallet, for anything that is painted. The server knows of no wallet, and
 * wagmi may have reconnected one before the code of the page arrives, so there is none
 * until React has hydrated the component: its first render must match the HTML.
 */
export function useWallet() {
  const { address, chainId, isConnected } = useConnection()
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false)
  return hydrated ? { address, chainId, isConnected } : NO_WALLET
}
