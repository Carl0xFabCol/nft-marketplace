import { Suspense } from "react"
import Link from "next/link"
import { ArrowRight, Plus } from "lucide-react"
import { Brand } from "@/components/Header"
import { OceanGallery } from "@/components/OceanGallery"
import { CollectionTiles } from "@/components/features/collections/CollectionTiles"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

const chain = chainLabel(DATA_CHAIN_ID)

async function Highlights() {
  const supabase = await getServerSupabase()
  const top = await CollectionService.getTopCollectionsByVolume(supabase, DATA_CHAIN_ID, 4).catch(() => null)
  if (!top?.length) return (
    <p className="empty">
      {top ? "No collections have traded yet." : "Collection highlights are unavailable."}{" "}
      <Link href="/launchpad">Visit the launchpad →</Link>
    </p>
  )
  return <CollectionTiles collections={top} />
}

export default function Home() {
  return (
    <>
      <OceanGallery />
      <section id="featured" className="frame highlights">
        <div className="section-title">
          <h2>Featured collections</h2>
          <Link href="/collections">View all <ArrowRight size={17} /></Link>
        </div>
        <Suspense fallback={<div className="card h-48 rounded-2xl motion-safe:animate-pulse" aria-label="Loading collections" />}>
          <Highlights />
        </Suspense>
      </section>
      <section id="guide" className="frame guide">
        <h2>How it works</h2>
        <div>
          <details>
            <summary>How do I get started?<Plus /></summary>
            <p><Link href="/explore">Explore the marketplace</Link> without a wallet. To trade, connect your wallet on {chain} and sign in. You can get test <NativeSymbol /> from the <Link href="/faucet">faucet</Link>.</p>
          </details>
          <details>
            <summary>How do I collect an NFT?<Plus /></summary>
            <p>Open a <Link href="/collections">collection</Link> and choose an NFT. Buy a listed item at its asking price or place a bid. Review the price and network in your wallet before confirming.</p>
          </details>
          <details>
            <summary>Can I launch my own collection?<Plus /></summary>
            <p>Open the <Link href="/launchpad">launchpad</Link> to create a collection. Choose a name and symbol, then set the supply, mint price and royalties. Your collection is registered automatically on {chain}.</p>
          </details>
        </div>
      </section>
      <footer className="frame home-footer">
        <Brand />
        <Link href="/explore">Marketplace</Link>
        <Link href="/launchpad">Launchpad</Link>
        <Link href="/faucet">Faucet</Link>
      </footer>
    </>
  )
}
