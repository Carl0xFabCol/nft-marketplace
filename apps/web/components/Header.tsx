"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useSyncExternalStore } from "react"
import { ArrowUpRight, Menu, Search, X } from "lucide-react"
import { useConnection } from "wagmi"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { Brand } from "./Brand"
import ConnectWallet from "./ConnectWallet"

const subscribe = () => () => {}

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
