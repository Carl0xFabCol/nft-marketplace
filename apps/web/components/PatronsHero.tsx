import Image from "next/image"
import Link from "next/link"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"

export function PatronsHero() {
  return (
    <section className="patrons-hero">
      <Image src="/patrons.webp" fill preload unoptimized
        alt="Three stone niches on a green façade, with statues of San Martín Caballero, San Homobono and San Pancracio" />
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
