"use client"

import { useState } from "react"
import Image from "next/image"
import { HoverLink } from "@/components/ui/HoverLink"
import { ArrowRight, ArrowUpRight } from "lucide-react"
import type { Collection } from "@/types/user.types"
import type { CollectionWith24hStats } from "@/services/collections.service"
import { TopCollectionsSlider, TopCollectionsSliderSkeleton } from "./TopColsSlider"
import CollectionsCol, { CollectionsColSkeleton } from "./CollectionsCol"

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
        <LaunchLink />
      </div>
      <RankingHead daily={daily} onChange={setDaily} />
      {rows ? <CollectionsCol collections={rows} mode={daily ? "daily" : "top"} /> : (
        <div className="empty" role="alert">Rankings unavailable. <button onClick={() => location.reload()}>Retry</button></div>
      )}
    </>
  )
}

export function TopCols24Skeleton() {
  return (
    <>
      <div className="showcase">
        <TopCollectionsSliderSkeleton />
        <LaunchLink />
      </div>
      <RankingHead daily={false} />
      <CollectionsColSkeleton mode="top" />
    </>
  )
}

function LaunchLink() {
  return (
    <HoverLink className="launch-link" href="/launchpad">
      <Image src="/art/day/launch-niche.webp" alt="" fill loading="eager" sizes="(max-width: 720px) 92vw, 31vw" />
      <h2>Launch your<br />collection</h2>
      <span className="action secondary">Get started <ArrowUpRight size={17} /></span>
    </HoverLink>
  )
}

function RankingHead({ daily, onChange }: { daily: boolean; onChange?: (daily: boolean) => void }) {
  return (
    <div className="ranking-head">
      <h2>Top collections</h2>
      <div className="period" role="group" aria-label="Volume period">
        <button aria-pressed={!daily} onClick={() => onChange?.(false)}>All time</button>
        <button aria-pressed={daily} onClick={() => onChange?.(true)}>24h</button>
      </div>
      <HoverLink href="/collections">View all <ArrowRight size={16} /></HoverLink>
    </div>
  )
}
