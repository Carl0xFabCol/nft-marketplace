import { Suspense } from "react"
import Link from "next/link"
import { Brand } from "@/components/Brand"
import { Facade } from "@/components/Facade"
import { PatronsHero } from "@/components/PatronsHero"
import { CollectionTiles } from "@/components/features/collections/CollectionTiles"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

const chain = chainLabel(DATA_CHAIN_ID)

const steps = [
  {
    title: "Get test funds",
    text: <>Get test <NativeSymbol /> from the faucet, then connect your wallet on {chain} and sign in.</>,
    href: "/faucet", action: "Go to the faucet",
  },
  {
    title: "Buy or bid",
    text: <>Buy an NFT at its asking price or place a bid. You can browse the marketplace without a wallet.</>,
    href: "/explore", action: "Explore NFTs",
  },
  {
    title: "Launch your own",
    text: <>Choose a name and symbol for your collection, then set the supply, mint price and royalties.</>,
    href: "/launchpad", action: "Launch a collection",
  },
]

async function Highlights() {
  const supabase = await getServerSupabase()
  const top = await CollectionService.getTopCollectionsByVolume(supabase, DATA_CHAIN_ID, 4).catch(() => null)
  if (!top?.length) return (
    <p className="frame empty">
      {top ? "No collections have traded yet." : "Collection highlights are unavailable."}{" "}
      <Link href="/launchpad">Open the launchpad</Link>
    </p>
  )
  return <CollectionTiles collections={top} />
}

export default function Home() {
  return (
    <>
      <Facade>
        <PatronsHero />
        <section id="guide" className="guide">
          <h2>How it works</h2>
          <ul className="steps">
            {steps.map(({ title, text, href, action }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
                <Link href={href}>{action}</Link>
              </li>
            ))}
          </ul>
        </section>
        <section id="featured" className="highlights">
          <div className="section-title">
            <div className="frame">
              <h2>Featured collections</h2>
              <Link href="/collections">View all collections</Link>
            </div>
          </div>
          <Suspense fallback={<div className="tiles" role="status" aria-label="Loading collections" />}>
            <Highlights />
          </Suspense>
        </section>
      </Facade>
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
