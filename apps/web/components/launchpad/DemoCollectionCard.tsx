import Link from "next/link"
import Image from "next/image"
import { Sparkles } from "lucide-react"
import { MintForm } from "@/components/MintForm"
import { nativeCurrency } from "@/lib/chains"
import type { DemoCollectionState } from "@/lib/demoCollection"

const DEMO_NAME = "Hypermarket Demo"

interface Props {
  state: DemoCollectionState
  chainId: number
}

/** Featured, free-to-mint demo collection at the top of /launchpad (FINAL_PLAN B4). */
export function DemoCollectionCard({ state, chainId }: Props) {
  const symbol = nativeCurrency(chainId).symbol

  return (
    <section aria-labelledby="demo-collection-title" className="mb-10 rounded-xl border border-(--accent)/40 bg-(--accent)/5 overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,280px)_1fr]">
      <div className="relative aspect-square w-full bg-(--accent)/10">
        <Image src="/demo-images/lagoon.svg" alt={DEMO_NAME} fill unoptimized sizes="(max-width: 768px) 100vw, 280px" className="object-cover" />
      </div>

      <div className="p-5 flex flex-col gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-(--accent)">
            <Sparkles className="w-3.5 h-3.5" /> Try it
          </p>
          <h2 id="demo-collection-title" className="text-2xl font-bold">
            {DEMO_NAME}
          </h2>
          <p className="text-sm text-(--muted) max-w-xl">Free to mint: you pay only gas in {symbol}. Then walk the full marketplace flow with your new NFT.</p>
        </div>

        <ol className="text-sm grid gap-1 list-decimal list-inside text-(--muted)">
          <li>
            <span className="text-(--foreground)">Mint</span> one or more NFTs below.
          </li>
          <li>
            <span className="text-(--foreground)">List</span> it for sale from its page.
          </li>
          <li>
            <span className="text-(--foreground)">Bid</span> on it or <span className="text-(--foreground)">buy</span> it, from a second wallet.
          </li>
        </ol>

        {state.status === "live" ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,320px)_auto] sm:items-end">
            <div className="rounded-lg border border-(--accent)/20">
              <MintForm contractAddress={state.address} name={DEMO_NAME} />
            </div>
            <Link href={`/collection/${state.address}`} className="text-sm text-(--accent) hover:underline">
              View the collection →
            </Link>
          </div>
        ) : (
          <p role="status" className="text-sm rounded-lg border border-dashed border-(--accent)/30 px-3 py-2 text-(--muted)">
            The demo collection is not deployed on {state.chainName} yet.
          </p>
        )}
      </div>
    </section>
  )
}
