"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useSyncExternalStore } from "react"
import { Menu, Search, X } from "lucide-react"
import { useConnection } from "wagmi"
import { APP_NAME } from "@/lib/site"
import ConnectWallet from "./ConnectWallet"

const subscribe = () => () => {}

export default function Header({ openWalletModal }: { openWalletModal: () => void }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false)
  const { address } = useConnection()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const links = [
    ["/", "Discover"],
    ["/collections", "Collections"],
    ["/launchpad", "Launchpad"],
    ...(mounted && address ? [["/user/" + address.toLowerCase(), "Portfolio"]] : []),
    ["/faucet", "Faucet"],
  ]
  const close = () => setOpen(false)

  return (
    <header className="mast" onKeyDown={e => { if (e.key === "Escape") close() }}>
      <div className="frame mast-inner">
        <Link href="/" className="brand" onClick={close} aria-label="Hypermarket home">
          <svg width="35" height="32" viewBox="0 0 40 36" aria-hidden="true">
            <path fill="var(--accent)" d="M10 3h10l-4 11h10l4-11h10L29 33H19l4-11H13L9 33H0z"/>
          </svg>
          <span>{APP_NAME}</span>
        </Link>
        <div id="navigation" className="navigation" data-open={open}>
          <nav aria-label="Main">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={close}
                aria-current={pathname === href || (href === "/collections" && pathname.startsWith("/collection/")) ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <form action="/collections" role="search" className="quick-search" onSubmit={close}>
            <Search size={16} />
            <input name="q" maxLength={64} aria-label="Search collections" placeholder="Search collections" />
          </form>
        </div>
        <div className="wallet">
          <ConnectWallet setWalletOptionsCard={() => { close(); openWalletModal() }} textMsg="Connect wallet" />
        </div>
        <button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={open} aria-controls="navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
