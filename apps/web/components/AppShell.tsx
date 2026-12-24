"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { WagmiProvider, createConfig, fallback, http } from "wagmi"
import { sepolia } from "wagmi/chains"
import { injected } from "wagmi/connectors"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AuthProvider } from "@/components/AuthProvider"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import Header from "@/components/Header"
import { AppBackdrop } from "@/components/AppBackdrop"
import ConnectWallet, { WalletDialogContext } from "@/components/ConnectWallet"
import { NetworkStatus } from "@/components/NetworkStatus"
import { IndexerStatus } from "@/components/IndexerStatus"
import { BACKUP_RPC_URLS, SUPPORTED_CHAINS } from "@/lib/chains"
import { useWallet } from "@/hooks/useWallet"

const WalletDialog = dynamic(() => import("@/components/WalletDialog"), { ssr: false })

const config = createConfig({
  // Sepolia only. To re-add Elysium, put it in SUPPORTED_CHAINS
  // and give it a transport pinned to ELYSIUM_RPC_URL from "@/lib/chains".
  chains: SUPPORTED_CHAINS,
  connectors: [injected()],
  // Prevent wagmi from rehydrating persisted wallet state during the first
  // client render, which would not match the server-rendered HTML.
  ssr: true,

  transports: {
    [sepolia.id]: fallback([http(BACKUP_RPC_URLS[sepolia.id]), http()]),
  },
})

// Without a stale time, every remount and every return to the tab asks the RPC
// again. What a transaction changes is refetched explicitly.
const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })

// The shell unmounts on the landing: one client per tab keeps what was read.
let browserClient: QueryClient | undefined
const getQueryClient = () => (typeof window === "undefined" ? createQueryClient() : (browserClient ??= createQueryClient()))

function AppHeader() {
  const { address } = useWallet()
  return <Header account={address} wallet={(close) => <ConnectWallet onOpen={close} textMsg="Connect wallet" />} />
}

/** Everything around the pages of the app: wallet, login, queries, header and footer. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(getQueryClient)
  const [walletDialog, setWalletDialog] = useState(false)

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <WalletDialogContext.Provider value={setWalletDialog}>
            <AppBackdrop />
            <AppHeader />
            <NetworkStatus />
            <main className="app-scroll">{children}</main>
          </WalletDialogContext.Provider>
          {walletDialog && <WalletDialog onClose={() => setWalletDialog(false)} />}
          <footer className="status-bar">
            <span>{chainLabel(DATA_CHAIN_ID)} · Testnet</span>
            <IndexerStatus />
          </footer>
        </AuthProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
