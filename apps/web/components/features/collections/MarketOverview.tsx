import type { ReactNode } from "react"
import Image from "next/image"
import { Activity } from "lucide-react"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatWei } from "@/lib/wei"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { HoverLink } from "@/components/ui/HoverLink"
import type { CollectionService } from "@/services/collections.service"
import type { Collection } from "@/types/user.types"

interface Props {
  /** null when it could not be read. */
  overview: Awaited<ReturnType<typeof CollectionService.getOverview>> | null
  collections: Collection[]
}

export function MarketOverview({ overview, collections }: Props) {
  if (!overview) return <MarketOverviewFallback />
  const { totals, sales } = overview
  return (
    <OverviewLayout totals={totals}>
      {sales.map((sale, index) => {
        const collection = collections.find(c => c.contract_address.toLowerCase() === sale.collection_address?.toLowerCase())
        if (!sale.collection_address || sale.token_id == null || sale.price == null) return null
        return (
          <HoverLink key={sale.id} href={`/collection/${sale.collection_address}/${sale.token_id}`} style={{ animationDelay: `${index * 60}ms` }}>
            {collection?.image_url && <Image src={collection.image_url} width={18} height={18} unoptimized alt="" />}
            {collection?.name || sale.collection_address.slice(0, 7) + "…"} #{sale.token_id}
            <b>{formatWei(sale.price)} <NativeSymbol /></b>
          </HoverLink>
        )
      })}
      {sales.length === 0 && <span>No sales yet</span>}
    </OverviewLayout>
  )
}

/** Same boxes as the loaded overview, so nothing below moves when the data arrives. */
export function MarketOverviewFallback() {
  return <OverviewLayout totals={[]} />
}

const LABELS = ["Collections", "NFTs", "Listings", "Sales"]

function OverviewLayout({ totals, children }: { totals: (number | null)[]; children?: ReactNode }) {
  return (
    <>
      <aside className="sales-strip" aria-label="Recent sales">
        <strong><Activity size={15} /> Recent sales</strong>
        <div className="no-scrollbar">{children}</div>
      </aside>
      <header className="market-overview">
        <div>
          <h1>Explore</h1>
          <p>NFTs on the {chainLabel(DATA_CHAIN_ID)} testnet</p>
        </div>
        <dl>
          {LABELS.map((label, index) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{totals[index]?.toLocaleString("en-US") ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </header>
    </>
  )
}
