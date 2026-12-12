"use client"

import Link from "next/link"
import Image from "next/image"
import { BadgeCheck, ChevronRight } from "lucide-react"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import type { Collection } from "@/types/user.types"
import type { CollectionWith24hStats } from "@/services/collections.service"
import { formatEtherText, formatWei } from "@/lib/wei"

interface Props {
  collections: (Collection | CollectionWith24hStats)[]
  mode?: "directory" | "daily" | "top"
  offset?: number
}

function price(value: string) {
  return value === "-" ? "—" : <>{value} <NativeSymbol className="unit" /></>
}

export default function CollectionsCol({ collections, mode = "directory", offset = 0 }: Props) {
  const daily = mode === "daily"
  const directory = mode === "directory"
  if (!collections.length) return <p className="empty">{daily ? "No sales in the last 24 hours." : "No collections found."}</p>

  return (
    <div className="market-table">
      <div className="market-row labels">
        <span>#</span><span>Collection</span><span>Floor price</span><span>{daily ? "24h volume" : "Total volume"}</span>
        <span>{directory ? "Top bid" : daily ? "24h sales" : "Sales"}</span><span>Royalty</span><span>Supply</span>
      </div>
      {collections.map((item, index) => {
        const name = item.name || item.symbol || "Untitled"
        const stats = "volume_24h" in item ? item : null
        return (
          <Link className="market-row" key={item.contract_address} href={"/collection/" + item.contract_address}>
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
          </Link>
        )
      })}
    </div>
  )
}
