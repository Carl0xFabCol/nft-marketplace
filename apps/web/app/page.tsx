import { Suspense, type CSSProperties } from "react"
import Link from "next/link"
import { Brand } from "@/components/Brand"
import { PatronsHero } from "@/components/PatronsHero"
import { CollectionTiles } from "@/components/features/collections/CollectionTiles"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

const chain = chainLabel(DATA_CHAIN_ID)

// `x` is where each niche starts in patrons.webp, on a 2535px wide scale.
const patrons = [
  {
    name: "San Martín Caballero", x: 791,
    legend: "A soldier who cut his cloak in two and gave half to a beggar.",
    text: <>Start with nothing. Get test <NativeSymbol /> from the faucet, then connect your wallet on {chain} and sign in.</>,
    href: "/faucet", action: "Go to the faucet",
  },
  {
    name: "San Homobono", x: 1191,
    legend: "A cloth merchant from Cremona, patron of business people.",
    text: <>Buy an NFT at its asking price or place a bid. You can browse the marketplace without a wallet.</>,
    href: "/explore", action: "Explore NFTs",
  },
  {
    name: "San Pancracio", x: 1590,
    legend: "Shopkeepers keep his statue by the till for work and good luck.",
    text: <>Launch your own collection. Choose a name and symbol, then set the supply, mint price and royalties.</>,
    href: "/launchpad", action: "Launch a collection",
  },
]

async function Highlights() {
  const supabase = await getServerSupabase()
  const top = await CollectionService.getTopCollectionsByVolume(supabase, DATA_CHAIN_ID, 4).catch(() => null)
  if (!top?.length) return (
    <p className="empty">
      {top ? "No collections have traded yet." : "Collection highlights are unavailable."}{" "}
      <Link href="/launchpad">Open the launchpad</Link>
    </p>
  )
  return <CollectionTiles collections={top} />
}

export default function Home() {
  return (
    <>
      <PatronsHero />
      <section id="guide" className="frame guide">
        <h2>How it works</h2>
        <ul className="patrons">
          {patrons.map(({ name, x, legend, text, href, action }) => (
            <li key={name}>
              <div className="patron-statue" style={{ "--x": x } as CSSProperties} aria-hidden="true" />
              <h3>{name}</h3>
              <p className="legend">{legend}</p>
              <p>{text}</p>
              <Link href={href}>{action}</Link>
            </li>
          ))}
        </ul>
      </section>
      <section id="featured" className="frame highlights">
        <div className="section-title">
          <h2>Featured collections</h2>
          <Link href="/collections">View all collections</Link>
        </div>
        <Suspense fallback={<div className="card h-48 motion-safe:animate-pulse" aria-label="Loading collections" />}>
          <Highlights />
        </Suspense>
      </section>
      <footer className="frame home-footer">
        <Brand />
        <nav aria-label="Footer">
          <Link href="/explore">Marketplace</Link>
          <Link href="/launchpad">Launchpad</Link>
          <Link href="/faucet">Faucet</Link>
        </nav>
      </footer>
    </>
  )
}
