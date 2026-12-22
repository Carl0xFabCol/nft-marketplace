"use client"
import { WagmiProvider, createConfig, http } from "wagmi"
import { sepolia } from "wagmi/chains"
import { injected } from "wagmi/connectors"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"
import { usePathname } from "next/navigation"
import { AuthProvider } from "@/components/AuthProvider"
import { TxProvider } from "./context/TxContext"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import Header from "@/components/Header"
import { WalletDialogContext } from "@/components/ConnectWallet"
import { RouteTransition } from "@/components/RouteTransition"
import { NetworkStatus } from "@/components/NetworkStatus"
import { IndexerStatus } from "@/components/IndexerStatus"
import { Modal } from "@/components/ui/Modal"
import { WalletOptions } from "./WalletOptions"
import { SUPPORTED_CHAINS } from "@/lib/chains"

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

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  const [walletOptionsCard, setWalletModal] = useState<boolean>(false)
  const landing = usePathname() === "/"
  const navigation = (
    <>
      <Header landing={landing} />
      <NetworkStatus />
    </>
  )

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TxProvider>
            <RouteTransition />
            <WalletDialogContext.Provider value={setWalletModal}>
              {landing ? (
                <div className="home-scroll">
                  {navigation}
                  <main>{children}</main>
                </div>
              ) : (
                <>
                  {navigation}
                  <main className="app-scroll">{children}</main>
                </>
              )}
            </WalletDialogContext.Provider>
            {walletOptionsCard && (
              <Modal
                id="woc"
                onClose={() => setWalletModal(false)}
                title="Connect wallet"
                headerClassName="!pb-2"
                backdropClassName="absolute w-full bg-[#0000006b] bottom-0 left-0 h-full flex items-center justify-center z-200"
                panelClassName="w-[400px] gap-2"
              >
                <div className="p-4">
                  <WalletOptions onConnect={() => setWalletModal(false)} />
                </div>
              </Modal>
            )}
            {!landing && <footer className="status-bar">
              <span>{chainLabel(DATA_CHAIN_ID)} · Testnet</span>
              <IndexerStatus />
            </footer>}
          </TxProvider>
        </AuthProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
