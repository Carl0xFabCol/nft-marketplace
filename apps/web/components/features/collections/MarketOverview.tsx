import type { ReactNode } from "react"
import Link from "next/link"
import Image from "next/image"
import { Activity } from "lucide-react"
import { ZERO_ADDRESS } from "@marketplace/shared"
import { getServerSupabase } from "@/lib/supabase/server"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatWei } from "@/lib/wei"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import type { Collection } from "@/types/user.types"

export async function MarketOverview({ collections }: { collections: Collection[] }) {
  const db = await getServerSupabase()
  const counts = { count: "exact", head: true } as const
  const [total, supply, listings, sales] = await Promise.all([
    db.from("collections").select("contract_address", counts).eq("chain_id", DATA_CHAIN_ID),
    db.from("nfts").select("token_id", counts).eq("chain_id", DATA_CHAIN_ID).neq("owner_wallet", ZERO_ADDRESS),
    db.from("listings").select("listing_id", counts).eq("chain_id", DATA_CHAIN_ID).eq("is_active", true),
    db.from("activity").select("id, collection_address, token_id, price::text", { count: "exact" })
      .eq("chain_id", DATA_CHAIN_ID).eq("event", "SALE").order("created_at", { ascending: false }).limit(10),
  ])
  return (
    <OverviewLayout totals={[total.count, supply.count, listings.count, sales.count]}>
      {sales.data?.map((sale, index) => {
        const collection = collections.find(c => c.contract_address.toLowerCase() === sale.collection_address?.toLowerCase())
        if (!sale.collection_address || sale.token_id == null || sale.price == null) return null
        return (
          <Link key={sale.id} href={`/collection/${sale.collection_address}/${sale.token_id}`} style={{ animationDelay: `${index * 60}ms` }}>
            {collection?.image_url && <Image src={collection.image_url} width={18} height={18} unoptimized alt="" />}
            {collection?.name || sale.collection_address.slice(0, 7) + "…"} #{sale.token_id}
            <b>{formatWei(sale.price)} <NativeSymbol /></b>
          </Link>
        )
      })}
      {sales.data?.length === 0 && <span>No sales yet</span>}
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
