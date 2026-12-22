"use client"

import { useState } from "react"
import Image from "next/image"
import { HoverLink } from "@/components/ui/HoverLink"
import { ArrowUpRight, ChevronLeft, ChevronRight, BadgeCheck } from "lucide-react"
import type { Collection } from "@/types/user.types"
import { formatEtherText, formatWei, toWei } from "@/lib/wei"
import { Bone } from "@/components/ui/Skeleton"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

export function TopCollectionsSlider({ collections }: { collections: Collection[] }) {
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState("")
  const count = Math.max(1, collections.length)
  const position = index % count
  const item = collections[position]
  const art = item?.banner_url || item?.image_url
  const floor = toWei(item?.floor_price)
  const cap = floor == null || item?.nft_count == null ? null : floor * BigInt(item.nft_count)

  return (
    <section className="spotlight" aria-label="Featured collections" aria-roledescription="carousel">
      {art && art !== broken && (
        <Image key={art} alt="" src={art} fill unoptimized loading="eager" className="object-cover" onError={() => setBroken(art)} />
      )}
      <div className="spot-copy" aria-live="polite">
        <h2>{item ? item.name || item.symbol || "Untitled" : "Discover collections"}
          {item?.is_verified && <BadgeCheck aria-label="Verified" className="inline ml-3 text-(--accent)" />}
        </h2>
        {item && (
          <dl>
            {[["Floor price", formatWei(item.floor_price)], ["Total volume", formatEtherText(item.total_volume)], ["Market cap", formatWei(cap)]].map(([label, amount]) => (
              <div key={label}><dt>{label}</dt><dd>{amount} {amount !== "-" && <NativeSymbol />}</dd></div>
            ))}
          </dl>
        )}
        <HoverLink className="action" href={item ? "/collection/" + item.contract_address : "/collections"}>
          {item ? "View collection" : "View all collections"} <ArrowUpRight size={18} />
        </HoverLink>
      </div>
      {count > 1 && (
        <div className="slide-controls">
          <span>{String(position + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}</span>
          <button aria-label="Previous slide" onClick={() => setIndex((position + count - 1) % count)}><ChevronLeft size={19} /></button>
          <button aria-label="Next slide" onClick={() => setIndex((position + 1) % count)}><ChevronRight size={19} /></button>
        </div>
      )}
    </section>
  )
}

export function TopCollectionsSliderSkeleton() {
  return (
    <section className="spotlight" inert>
      <div className="spot-copy">
        <h2><Bone>Collection</Bone></h2>
        <dl>
          {["Floor price", "Total volume", "Market cap"].map(label => (
            <div key={label}><dt>{label}</dt><dd><Bone>0.000 <span>ETH</span></Bone></dd></div>
          ))}
        </dl>
        <span className="action">View collection <ArrowUpRight size={18} /></span>
      </div>
    </section>
  )
}
