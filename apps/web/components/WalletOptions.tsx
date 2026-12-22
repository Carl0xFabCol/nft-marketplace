"use client"
import { LuWallet } from "react-icons/lu"
import { useConnect, useConnectors } from "wagmi"
import { useWallet } from "@/hooks/useWallet"
import Image from "next/image"
import { useEffect } from "react"
interface Props {
  onConnect: () => void
}
export function WalletOptions({ onConnect }: Props) {
  const { connect, isPending, error } = useConnect()
  const connectors = useConnectors()
  const { isConnected } = useWallet()

  useEffect(() => {
    if (isConnected) {
      onConnect()
    }
  }, [isConnected, onConnect])
  return (
    <div className="flex flex-col gap-2 z-20 ">
      {connectors.map((connector) => (
        <button
          key={connector.uid}
          disabled={isPending}
          onClick={() => connect({ connector })}
          className="rounded-xl border border-white/10 flex items-center w-full px-4 py-3 hover:opacity-100! not-hover:bg-transparent! hover:bg-(--accent)/20! text-(--text)! transition-colors duration-200"
        >
          <div className="flex flex-1 items-center justify-center">
            {connector.name == "Injected" && <LuWallet />}
            {connector.name == "Rabby Wallet" && <Image src="https://raw.githubusercontent.com/RabbyHub/logo/refs/heads/master/symbol.png" alt="Rabby Wallet" width={32} height={32} className="w-8" />}
            {connector.name == "Brave Wallet" && <Image src="https://avatars.githubusercontent.com/u/12301619?s=200&v=4" alt="Brave Wallet" width={32} height={32} className="w-8 p-1" />}
            {connector.name == "Phantom" && (
              <div className="rounded-full overflow-hidden flex items-center justify-center w-8 h-8">
                <Image src="/phantom.png" alt="Phantom" width="20" height="20" />
              </div>
            )}
            {connector.name == "MetaMask" && (
              <div className="rounded-full overflow-hidden flex items-center justify-center w-8 h-8">
                <Image src="/metamask.png" alt="Metamask" width="20" height="20" />
              </div>
            )}
          </div>
          <span className="flex-5">{connector.name === "Injected" ? "Browser wallet" : connector.name}</span>
          <div className="flex-1"></div>
        </button>
      ))}
      {isPending && <p role="status" className="text-sm text-(--muted)">Confirm the connection in your wallet.</p>}
      {error && <p role="alert" className="text-sm text-red-300">Could not connect. Check that your wallet is installed and unlocked, then try again.</p>}
    </div>
  )
}
