"use client"

import { useState, useSyncExternalStore } from "react"
import dynamic from "next/dynamic"
import { WagmiProvider, createConfig, http, useConnection } from "wagmi"
import { sepolia } from "wagmi/chains"
import { injected } from "wagmi/connectors"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AuthProvider } from "@/components/AuthProvider"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import Header from "@/components/Header"
import ConnectWallet, { WalletDialogContext } from "@/components/ConnectWallet"
import { NetworkStatus } from "@/components/NetworkStatus"
import { IndexerStatus } from "@/components/IndexerStatus"
import { SUPPORTED_CHAINS } from "@/lib/chains"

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
    [sepolia.id]: http(),
  },
})

// Without a stale time, every remount and every return to the tab asks the RPC
// again. What a transaction changes is refetched explicitly.
const createQueryClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })

// The shell unmounts on the landing: one client per tab keeps what was read.
let browserClient: QueryClient | undefined
const getQueryClient = () => (typeof window === "undefined" ? createQueryClient() : (browserClient ??= createQueryClient()))

const subscribe = () => () => {}

function AppHeader() {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false)
  const { address } = useConnection()
  return <Header account={mounted ? address : undefined} wallet={(close) => <ConnectWallet onOpen={close} textMsg="Connect wallet" />} />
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
