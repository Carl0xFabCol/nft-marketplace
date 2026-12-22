"use client"

import Image from "next/image"
import Link from "next/link"
import { BadgeCheck } from "lucide-react"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { Bone, COLLECTION_PLACEHOLDERS, LoadingMark } from "@/components/ui/Skeleton"
import { formatEtherText, formatWei } from "@/lib/wei"
import type { Collection } from "@/types/user.types"

export function CollectionTiles({ collections }: { collections: Collection[] }) {
  return (
    <div className="tiles">
      {collections.map(item => {
        const art = item.banner_url || item.image_url
        const floor = formatWei(item.floor_price)
        const volume = formatEtherText(item.total_volume)
        return (
          <Link className="tile" key={item.contract_address} href={"/collection/" + item.contract_address}>
            <div className="tile-art">
              {art && <Image src={art} alt="" fill unoptimized onError={e => { e.currentTarget.hidden = true }} />}
            </div>
            <div className="tile-body">
              <h3>
                <span className="truncate">{item.name || item.symbol || "Untitled"}</span>
                {item.is_verified && <BadgeCheck aria-label="Verified" size={18} />}
              </h3>
              <dl>
                <div><dt>Floor price</dt><dd>{floor === "-" ? "—" : <>{floor} <NativeSymbol /></>}</dd></div>
                <div><dt>Total volume</dt><dd>{volume === "-" ? "—" : <>{volume} <NativeSymbol /></>}</dd></div>
              </dl>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

export function CollectionTilesSkeleton() {
  const amount = <Bone>0.000 <span>ETH</span></Bone>
  return (
    <>
      <div className="tiles">
        {COLLECTION_PLACEHOLDERS.map(i => (
          <div className="tile" key={i}>
            <div className="tile-art" />
            <div className="tile-body">
              <h3><Bone>Collection</Bone></h3>
              <dl>
                <div><dt>Floor price</dt><dd>{amount}</dd></div>
                <div><dt>Total volume</dt><dd>{amount}</dd></div>
              </dl>
            </div>
          </div>
        ))}
      </div>
      <LoadingMark label="Loading collections" />
    </>
  )
}
