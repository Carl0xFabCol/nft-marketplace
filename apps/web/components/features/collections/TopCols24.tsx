"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, ArrowUpRight } from "lucide-react"
import type { Collection } from "@/types/user.types"
import type { CollectionWith24hStats } from "@/services/collections.service"
import { TopCollectionsSlider } from "./TopColsSlider"
import { CardOrbit } from "@/components/CardOrbit"
import CollectionsCol from "./CollectionsCol"

interface Props {
  initialCollections: Collection[] | null
  initialCollections24: CollectionWith24hStats[] | null
}

export function TopCols24({ initialCollections, initialCollections24 }: Props) {
  const [daily, setDaily] = useState(false)
  const rows = daily ? initialCollections24 : initialCollections
  return (
    <>
      <div className="showcase">
        <TopCollectionsSlider collections={initialCollections?.length ? initialCollections : initialCollections24 ?? []} />
        <Link className="launch-link" href="/launchpad">
          <CardOrbit />
          <span className="eyebrow">Launchpad</span>
          <h2>Launch your<br /><em>collection</em></h2>
          <span className="action secondary">Get started <ArrowUpRight size={17} /></span>
        </Link>
      </div>
      <div className="ranking-head">
        <h2>Top collections</h2>
        <div className="period" role="group" aria-label="Volume period">
          <button aria-pressed={!daily} onClick={() => setDaily(false)}>All time</button>
          <button aria-pressed={daily} onClick={() => setDaily(true)}>24h</button>
        </div>
        <Link href="/collections">View all <ArrowRight size={16} /></Link>
      </div>
      {rows ? <CollectionsCol collections={rows} mode={daily ? "daily" : "top"} /> : (
        <div className="empty" role="alert">Rankings unavailable. <button onClick={() => location.reload()}>Retry</button></div>
      )}
    </>
  )
}
