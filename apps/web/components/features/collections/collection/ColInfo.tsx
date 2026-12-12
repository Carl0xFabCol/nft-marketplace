"use client"

import { useState } from "react"
import Image from "next/image"
import { formatEtherText } from "@/lib/wei"
import { FaExternalLinkAlt } from "react-icons/fa"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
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
      <div className="flex gap-4 items-center min-w-0">
        {col?.image_url && <Image width={76} height={76} unoptimized src={col.image_url} alt="" className="rounded-2xl size-16 sm:size-20 object-cover" />}
        <div className="min-w-0">
          <h1 className="font-bold text-3xl sm:text-4xl truncate">{col?.name || "Collection"}</h1>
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
