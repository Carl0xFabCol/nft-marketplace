"use client"

import { HoverLink } from "@/components/ui/HoverLink"
import { usePathname } from "next/navigation"
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { ArrowUpRight, Menu, Search, X } from "lucide-react"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { Brand } from "./Brand"
import { loadNavLetters, scrambleNav, settleNav, stayNav } from "./navMorph"
import { useNavBar } from "./useNavBar"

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

/** Between the landing and the app, one menu turns into the other, letter by letter. */
function useNavMorph(landing: boolean, nav: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = nav.current
    if (!element) return
    settleNav(element, landing)
    loadNavLetters()
    const leave = () => scrambleNav(element, landing)
    window.addEventListener("menu-leave", leave)
    window.addEventListener("menu-stay", stayNav)
    return () => {
      window.removeEventListener("menu-leave", leave)
      window.removeEventListener("menu-stay", stayNav)
      // Without a click, as with the Back button, the change starts here.
      leave()
    }
  }, [landing, nav])
}

interface HeaderProps {
  landing?: boolean
  /** Connected wallet, which adds its portfolio to the menu. */
  account?: string
  /** The wallet button; it gets a function that closes the menu. */
  wallet?: (close: () => void) => ReactNode
}

/** Of the landing and of the app. The landing has no wallet code, so the app passes its own in. */
export default function Header({ landing = false, account, wallet }: HeaderProps) {
  const header = useLogoGlide(landing)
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
    ["/swap", "Swap"],
    ["/pools", "Pools"],
    ["/staking", "Staking"],
    ["/airdrop", "Airdrop"],
    ...(account ? [["/user/" + account.toLowerCase(), "Portfolio"]] : []),
    ["/faucet", "Faucet"],
  ]
  const current = links.find(([href]) => pathname === href || (href === "/collections" && pathname.startsWith("/collection/")) || (["/swap", "/pools"].includes(href) && pathname.startsWith(href + "/")))?.[0]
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
              <HoverLink key={href} href={href} onClick={close} aria-current={href === current ? "page" : undefined}>
                {label}
              </HoverLink>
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
            <HoverLink className="action" href="/explore" onClick={close}>Open app <ArrowUpRight size={17} /></HoverLink>
          </div>
        ) : <div className="wallet">{wallet?.(close)}</div>}
        <button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={open} aria-controls="navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
