"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import ConnectWallet from "./ConnectWallet"
import { useSyncExternalStore } from "react"
import { useAccount } from "wagmi"
import { APP_NAME } from "@/lib/site"
import { useAuth } from "./AuthProvider"

interface Props {
  openWalletModal: () => void
}
export default function Header({ openWalletModal }: Props) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )

  const { session } = useAuth()
  const pathname = usePathname()
  const { address } = useAccount()
  const linkClass = (path: string) => {
    return `h-7 ${pathname == path ? "text-(--accent)" : "text-(--text) hover:text-(--accent)"}`
  }

  return (
    <header className=" flex justify-center items-center card z-100 relative">
      <div className={` px-4 card  w-full items-center fixed top-0 z-20 ${address && session ? " py-2 " : " py-3.5 "}`}>
        <div className="flex  w-full items-center">
          <h1 className="text-xl font-bold justify-center flex  ">{APP_NAME}</h1>

          <nav className="flex gap-4  ml-10 items-center text-sm  ">
            <Link href="/" className={linkClass("/")}>
              Home
            </Link>
            <Link href="/collections" className={linkClass("/collections")}>
              Collections
            </Link>
            {address && mounted && (
              <Link href={address ? `/user/${address.toLowerCase()}` : "/"} className={linkClass(`/user/${address.toLowerCase()}`)}>
                Portfolio
              </Link>
            )}
            <Link href="/launchpad" className={linkClass("/launchpad")}>
              Launchpad
            </Link>
            <Link href="/faucet" className={linkClass("/faucet")}>
              Faucet
            </Link>
          </nav>
          <div className="flex gap-4 items-center justify-end flex-1 ">
            <div className="flex">
              <ConnectWallet setWalletOptionsCard={openWalletModal} textMsg={"CONNECT WALLET"} />
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}
