"use client"

import Image from "next/image"
import { BadgeCheck, ChevronRight } from "lucide-react"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { EmptyState } from "@/components/ui/EmptyState"
import { HoverLink } from "@/components/ui/HoverLink"
import { Bone, COLLECTION_PLACEHOLDERS } from "@/components/ui/Skeleton"
import type { Collection } from "@/types/user.types"
import type { CollectionWith24hStats } from "@/services/collections.service"
import { formatEtherText, formatWei } from "@/lib/wei"

type Mode = "directory" | "daily" | "top"

interface Props {
  collections: (Collection | CollectionWith24hStats)[]
  mode?: Mode
  offset?: number
}

function price(value: string) {
  return value === "-" ? "—" : <>{value} <NativeSymbol className="unit" /></>
}

function Labels({ mode }: { mode: Mode }) {
  const daily = mode === "daily"
  return (
    <div className="market-row labels">
      <span>#</span><span>Collection</span><span>Floor price</span><span>{daily ? "24h volume" : "Total volume"}</span>
      <span>{mode === "directory" ? "Top bid" : daily ? "24h sales" : "Sales"}</span><span>Royalty</span><span>Supply</span>
    </div>
  )
}

export function CollectionsColSkeleton({ mode = "directory" }: { mode?: Mode }) {
  const amount = <Bone>0.000 <span className="unit">ETH</span></Bone>
  return (
    <div className="market-table">
      <Labels mode={mode} />
      {COLLECTION_PLACEHOLDERS.map(index => (
        <div className="market-row" key={index}>
          <span>{index + 1}</span>
          <span className="collection-id">
            <span className="avatar" />
            <span className="truncate"><Bone>Collection name</Bone><small><Bone>SYMB</Bone></small></span>
          </span>
          <span>{amount}</span>
          <span>{amount}</span>
          <span>{mode === "directory" ? amount : <Bone>00</Bone>}</span>
          <span><Bone>0.0%</Bone></span>
          <span><Bone>0,000</Bone></span>
          <ChevronRight size={16} />
        </div>
      ))}
    </div>
  )
}

export default function CollectionsCol({ collections, mode = "directory", offset = 0 }: Props) {
  const daily = mode === "daily"
  const directory = mode === "directory"
  if (!collections.length) return <EmptyState art={directory ? "search" : "collections"}>{daily ? "No sales in the last 24 hours" : "No collections found"}</EmptyState>

  return (
    <div className="market-table">
      <Labels mode={mode} />
      {collections.map((item, index) => {
        const name = item.name || item.symbol || "Untitled"
        const stats = "volume_24h" in item ? item : null
        return (
          <HoverLink className="market-row" key={item.contract_address} href={"/collection/" + item.contract_address}>
            <span>{index + offset + 1}</span>
            <span className="collection-id">
              <span className="avatar">{name.slice(0, 1)}
                {item.image_url && <Image src={item.image_url} alt="" fill unoptimized onError={e => { e.currentTarget.hidden = true }} />}
              </span>
              <span className="truncate">{name}<small>{item.symbol}</small></span>
              {item.is_verified && <BadgeCheck aria-label="Verified" size={16} className="shrink-0 text-(--accent)" />}
            </span>
            <span>{price(formatWei(item.floor_price))}</span>
            <span>{price(stats ? formatWei(stats.volume_24h) : formatEtherText(item.total_volume))}</span>
            <span>{directory ? price(formatWei(item.top_bid?.price)) : (stats?.sales_24h ?? item.total_sales ?? "—")}</span>
            <span>{item.royalty_fee == null ? "—" : item.royalty_fee / 100 + "%"}</span>
            <span>{item.nft_count?.toLocaleString("en-US") ?? "—"}</span>
            <ChevronRight size={16} />
          </HoverLink>
        )
      })}
    </div>
  )
}
