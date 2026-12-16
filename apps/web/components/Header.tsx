"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useSyncExternalStore } from "react"
import { ArrowUpRight, Menu, Search, X } from "lucide-react"
import { useConnection } from "wagmi"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import ConnectWallet from "./ConnectWallet"

const subscribe = () => () => {}

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/" className="brand" onClick={onClick} aria-label="Hypermarket home">
      <svg width="37" height="32" viewBox="0 0 42 36" aria-hidden="true">
        <path fill="currentColor" d="M1 22C1 12 9 3 19 3l-5 13C20 16 24 3 40 3l-4 11c-2 6-7 9-13 9l2-5C15 19 17 33 1 33l4-11z" />
        <path fill="currentColor" d="M20 33c3-10 10-6 15-13l-2 6c-2 5-6 7-13 7Z"/>
      </svg>
      <span>Hypermarket</span>
    </Link>
  )
}

export default function Header({ landing }: { landing: boolean }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false)
  const { address } = useConnection()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const links = landing ? [
    ["/explore", "Marketplace"],
    ["/launchpad", "Launchpad"],
    ["#guide", "How it works"],
  ] : [
    ["/explore", "Explore"],
    ["/collections", "Collections"],
    ["/launchpad", "Launchpad"],
    ...(mounted && address ? [["/user/" + address.toLowerCase(), "Portfolio"]] : []),
    ["/faucet", "Faucet"],
  ]
  const close = () => setOpen(false)

  return (
    <header className={landing ? "mast home-mast" : "mast"} onKeyDown={e => { if (e.key === "Escape") close() }}>
      <div className="frame mast-inner">
        <Brand onClick={close} />
        <div id="navigation" className="navigation" data-open={open}>
          <nav aria-label="Main">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={close}
                aria-current={pathname === href || (href === "/collections" && pathname.startsWith("/collection/")) ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          {!landing && <form action="/collections" role="search" className="quick-search" onSubmit={close}>
            <Search size={16} />
            <input name="q" maxLength={64} aria-label="Search collections" placeholder="Search collections" />
          </form>}
        </div>
        {landing ? (
          <div className="home-actions">
            <span className="network">{chainLabel(DATA_CHAIN_ID)} Testnet</span>
            <Link className="action" href="/explore" onClick={close}>Open app <ArrowUpRight size={17} /></Link>
          </div>
        ) : <div className="wallet">
          <ConnectWallet onOpen={close} textMsg="Connect wallet" />
        </div>}
        <button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={open} aria-controls="navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
