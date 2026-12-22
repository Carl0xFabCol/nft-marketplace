import Image from "next/image"
import { HoverLink } from "@/components/ui/HoverLink"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"

export function PatronsHero() {
  return (
    <section className="patrons-hero">
      {/* It stays in the dark behind the smoke, so it needs no more pixels than this. */}
      <Image src="/patrons.webp" fill preload sizes="(max-width: 720px) 540px, 1920px"
        alt="Three stone niches on a green façade, with statues of San Martín Caballero, San Homobono and San Pancracio" />
      <div className="frame patrons-copy">
        <h1>Every collection <br />finds its market</h1>
        <div>
          <p>Buy, sell and launch NFT collections on the {chainLabel(DATA_CHAIN_ID)} testnet.</p>
          <div className="hero-buttons">
            <HoverLink href="/explore" className="action">Explore NFTs</HoverLink>
            <HoverLink href="/launchpad" className="action secondary">Launch a collection</HoverLink>
          </div>
        </div>
      </div>
    </section>
  )
}
