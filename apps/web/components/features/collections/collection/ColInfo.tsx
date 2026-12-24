"use client"

import { useState } from "react"
import Image from "next/image"
import { formatEtherText } from "@/lib/wei"
import { FaExternalLinkAlt } from "react-icons/fa"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { Bone } from "@/components/ui/Skeleton"
import { FiCopy } from "react-icons/fi"
import { explorerTokenUrl } from "@/lib/chains"


interface ColRow {
  image_url: string | null
  name: string | null
  royalty_fee: number | null
  /** Ether-denominated decimal text (exact). */
  total_volume: string | null
  total_sales: number | null
}

export default function ColInfo({ col, colAddress, chainId }: { col: ColRow | null; colAddress: string; chainId: number }) {
  const [message, setMessage] = useState("")
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(colAddress)
      setMessage("Copied")
    } catch {
      setMessage("Copy unavailable")
    }
    setTimeout(() => setMessage(""), 2000)
  }

  return (
    <header className="flex flex-wrap gap-6 items-center justify-between mb-6">
      <div className="flex gap-5 items-center min-w-0">
        <Image width={96} height={116} unoptimized={Boolean(col?.image_url)} src={col?.image_url || "/art/day/collection-placeholder.webp"} alt="" className="niche shrink-0 w-18 h-22 sm:w-24 sm:h-29 object-cover" />
        <div className="min-w-0">
          <h1 className="truncate">{col?.name || "Collection"}</h1>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-(--muted) mt-2">
            <button onClick={copyAddress} aria-label="Copy contract address" className="flex items-center gap-2 bg-transparent! text-(--muted)!">
              {colAddress.slice(0, 6)}…{colAddress.slice(-5)} <FiCopy />
            </button>
            <a href={explorerTokenUrl(colAddress, chainId)} aria-label="View contract in explorer" target="_blank" rel="noreferrer"><FaExternalLinkAlt /></a>
            <span role="status">{message}</span>
          </div>
        </div>
      </div>
      <dl className="flex gap-6 sm:gap-10 text-sm font-bold">
        <div><dt className="text-(--muted) font-normal">Total volume</dt><dd>{formatEtherText(col?.total_volume)} {col?.total_volume != null && <NativeSymbol />}</dd></div>
        <div><dt className="text-(--muted) font-normal">Sales</dt><dd>{col?.total_sales ?? "—"}</dd></div>
        <div><dt className="text-(--muted) font-normal">Royalty</dt><dd>{col?.royalty_fee == null ? "—" : col.royalty_fee / 100 + "%"}</dd></div>
      </dl>
    </header>
  )
}

export function ColInfoSkeleton() {
  return (
    <header className="flex flex-wrap gap-6 items-center justify-between mb-6">
      <div className="flex gap-5 items-center min-w-0">
        <div className="niche bone-box shrink-0 w-18 h-22 sm:w-24 sm:h-29" />
        <div className="min-w-0">
          <h1 className="truncate"><Bone>Collection</Bone></h1>
          <div className="flex text-xs font-mono mt-2"><Bone>0x0000…00000 00 00</Bone></div>
        </div>
      </div>
      <dl className="flex gap-6 sm:gap-10 text-sm font-bold">
        <div><dt className="text-(--muted) font-normal">Total volume</dt><dd><Bone>0.000 ETH</Bone></dd></div>
        <div><dt className="text-(--muted) font-normal">Sales</dt><dd><Bone>00</Bone></dd></div>
        <div><dt className="text-(--muted) font-normal">Royalty</dt><dd><Bone>0%</Bone></dd></div>
      </dl>
    </header>
  )
}
