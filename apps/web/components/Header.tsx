"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"
import { ArrowUpRight, Menu, Search, X } from "lucide-react"
import { useConnection } from "wagmi"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { Brand } from "./Brand"
import ConnectWallet from "./ConnectWallet"
import { cancelNavMorph, loadNavLetters, scrambleNav, settleNav } from "./navMorph"
import { useNavBar } from "./useNavBar"

const subscribe = () => () => {}

// The landing and the app each mount their own header. The one that leaves notes
// where its logo was, and the next one glides its logo from there.
let lastLogo: { x: number; y: number; landing: boolean } | null = null

function useLogoGlide(landing: boolean) {
  const header = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const element = header.current
    const logo = element?.querySelector<HTMLElement>(".brand")
    if (!element || !logo) return
    const from = lastLogo
    const box = logo.getBoundingClientRect()
    if (from && from.landing !== landing && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // A header scrolled out of sight slides in from just above the page.
      const y = Math.max(from.y, -box.height * 2) - box.y
      logo.animate([{ transform: `translate(${from.x - box.x}px, ${y}px)` }, { transform: "none" }],
        { duration: 700, easing: "cubic-bezier(.3,0,.1,1)" })
      for (const other of element.querySelectorAll(".mast-inner > :not(.brand)")) {
        other.animate([{ opacity: 0 }, { opacity: 0, offset: .25 }, { opacity: 1 }], { duration: 700, easing: "ease-out" })
      }
    }
    return () => {
      const { x, y } = logo.getBoundingClientRect()
      lastLogo = { x, y, landing }
    }
  }, [landing])
  return header
}

/** Leaving the landing, its menu turns into the one of the app, letter by letter. */
function useNavMorph(landing: boolean, nav: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = nav.current
    if (!element) return
    if (!landing) return settleNav(element)
    cancelNavMorph()
    loadNavLetters()
    const leave = () => scrambleNav(element)
    window.addEventListener("landing-leave", leave)
    window.addEventListener("landing-stay", cancelNavMorph)
    return () => {
      window.removeEventListener("landing-leave", leave)
      window.removeEventListener("landing-stay", cancelNavMorph)
      // Without a click, as with the Forward button, the change starts here.
      leave()
    }
  }, [landing, nav])
}

export default function Header({ landing }: { landing: boolean }) {
  const header = useLogoGlide(landing)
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
  const current = links.find(([href]) => pathname === href || (href === "/collections" && pathname.startsWith("/collection/")))?.[0]
  const nav = useNavBar(current)
  useNavMorph(landing, nav)
  const close = () => setOpen(false)

  return (
    <header ref={header} className={landing ? "mast home-mast" : "mast"} onKeyDown={e => { if (e.key === "Escape") close() }}>
      <div className="frame mast-inner">
        <Brand onClick={close} />
        <div id="navigation" className="navigation" data-open={open}>
          <nav ref={nav} aria-label="Main">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={close} aria-current={href === current ? "page" : undefined}>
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
