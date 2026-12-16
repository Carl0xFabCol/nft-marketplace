"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { ArrowRight, ArrowDown, ChevronLeft, ChevronRight, Rocket } from "lucide-react"
import { Particles } from "./Particles"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"

const artworks = [
  { src: "/breach.webp", alt: "A whale breaching in a spray of jade light" },
  { src: "/drift.webp", alt: "A jellyfish trailing violet filaments" },
  { src: "/current.webp", alt: "A golden koi flowing through a dark current" },
]

export function OceanGallery() {
  const [active, setActive] = useState(0)
  const cycle = (delta: number) => setActive(index => (index + delta + artworks.length) % artworks.length)

  return (
    <section className="ocean" aria-label="Hypermarket" aria-roledescription="carousel">
      <div className="ocean-art">
        {artworks.map(({ src, alt }, index) => (
          <Image key={src} src={src} alt={alt} fill unoptimized preload={index === 0} aria-hidden={active !== index} />
        ))}
        <Particles />
      </div>
      <div className="frame ocean-inner">
        <div className="ocean-copy">
          <span className="eyebrow">NFT Marketplace</span>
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
            <button onClick={() => cycle(-1)} aria-label="Previous artwork"><ChevronLeft size={18} /></button>
            <div className="art-index" aria-hidden="true">
              0{active + 1}
              <span><i style={{ transform: `translateX(${100 * active}%)` }} /></span>
              <span>0{artworks.length}</span>
            </div>
            <span className="sr-only" aria-live="polite">{artworks[active].alt}</span>
            <button onClick={() => cycle(1)} aria-label="Next artwork"><ChevronRight size={18} /></button>
          </div>
        </div>
      </div>
    </section>
  )
}
