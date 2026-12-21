"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { startSmoke } from "./smoke"

export function PatronsHero() {
  const hero = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // "waiting" shows a flat green cover, so the façade never flashes uncovered.
  const [smoke, setSmoke] = useState<"waiting" | "on" | "off">("waiting")

  useEffect(() => {
    if (!hero.current || !canvas.current) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const stop = startSmoke(canvas.current, hero.current, () => setSmoke("on"), () => setSmoke("off"))
    if (stop) return stop
    const failed = requestAnimationFrame(() => setSmoke("off"))
    return () => cancelAnimationFrame(failed)
  }, [])

  return (
    <section ref={hero} className="patrons-hero" data-smoke={smoke}>
      <Image src="/patrons.webp" fill preload unoptimized
        alt="Three stone niches on a green façade, with statues of San Martín Caballero, San Homobono and San Pancracio" />
      <canvas ref={canvas} aria-hidden="true" />
      <div className="frame patrons-copy">
        <h1>Every collection <br />finds its market</h1>
        <div>
          <p>Buy, sell and launch NFT collections on the {chainLabel(DATA_CHAIN_ID)} testnet.</p>
          <div className="hero-buttons">
            <Link href="/explore" className="action">Explore NFTs</Link>
            <Link href="/launchpad" className="action secondary">Launch a collection</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
