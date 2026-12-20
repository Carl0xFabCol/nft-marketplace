"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ArrowRight, ArrowDown, ChevronLeft, ChevronRight, Rocket } from "lucide-react"
import { CardDeck } from "./CardDeck"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"

export function OceanGallery() {
  const hero = useRef<HTMLElement>(null)
  const [dealt, setDealt] = useState(false)
  const toggle = () => setDealt(value => !value)

  useEffect(() => {
    const section = hero.current
    if (!section) return

    function follow(event: PointerEvent) {
      if (event.pointerType === "touch") return
      const x = 2 * event.clientX / window.innerWidth - 1
      section?.style.setProperty("--pointer-x", x.toFixed(3))
    }
    const center = () => section.style.removeProperty("--pointer-x")
    window.addEventListener("pointermove", follow)
    document.documentElement.addEventListener("pointerleave", center)
    window.addEventListener("blur", center)
    return () => {
      window.removeEventListener("pointermove", follow)
      document.documentElement.removeEventListener("pointerleave", center)
      window.removeEventListener("blur", center)
    }
  }, [])

  return (
    <section ref={hero} className="ocean" aria-label="Hypermarket" aria-roledescription="carousel">
      <CardDeck dealt={dealt} onToggle={toggle} />
      <div className="frame ocean-inner">
        <div className="ocean-copy">
          <h1>Collect the<br /><em>extraordinary.</em></h1>
          <p>Discover, trade, and launch NFT collections on the {chainLabel(DATA_CHAIN_ID)} testnet.</p>
          <div className="ocean-buttons">
            <Link href="/explore" className="action">Explore NFTs <ArrowRight size={18} /></Link>
            <Link href="/launchpad" className="action secondary"><Rocket size={17} /> Launchpad</Link>
          </div>
        </div>
        <div className="ocean-bottom">
          <a href="#featured"><ArrowDown size={16} /> Scroll to discover</a>
          <div className="art-controls">
            <button onClick={toggle} aria-label="Previous artwork"><ChevronLeft size={18} /></button>
            <div className="art-index" aria-hidden="true">
              {dealt ? "02" : "01"}
              <span><i style={{ transform: dealt ? "translateX(100%)" : "none" }} /></span>
              <span>02</span>
            </div>
            <span className="sr-only" aria-live="polite">{dealt ? "Six cards in a grid" : "A deck of playing cards"}</span>
            <button onClick={toggle} aria-label="Next artwork"><ChevronRight size={18} /></button>
          </div>
        </div>
      </div>
    </section>
  )
}
