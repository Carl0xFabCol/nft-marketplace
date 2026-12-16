import Link from "next/link"
import Image from "next/image"
import { Activity, Layers, ShoppingBag, Tag, Images } from "lucide-react"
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
  const metrics = [
    { label: "Collections", value: total.count, Icon: Layers },
    { label: "NFTs", value: supply.count, Icon: Images },
    { label: "Listings", value: listings.count, Icon: Tag },
    { label: "Sales", value: sales.count, Icon: ShoppingBag },
  ]
  return (
    <>
      {!!sales.data?.length && (
        <aside className="sales-strip" aria-label="Recent sales">
          <strong><Activity size={15} /> Recent sales</strong>
          <div className="no-scrollbar">
            {sales.data.map(sale => {
              const collection = collections.find(c => c.contract_address.toLowerCase() === sale.collection_address?.toLowerCase())
              if (!sale.collection_address || sale.token_id == null || sale.price == null) return null
              return (
                <Link key={sale.id} href={`/collection/${sale.collection_address}/${sale.token_id}`}>
                  {collection?.image_url && <Image src={collection.image_url} width={18} height={18} unoptimized alt="" />}
                  {collection?.name || sale.collection_address.slice(0, 7) + "…"} #{sale.token_id}
                  <b>{formatWei(sale.price)} <NativeSymbol /></b>
                </Link>
              )
            })}
          </div>
        </aside>
      )}
      <header className="market-overview">
        <div>
          <h1>Explore</h1>
          <p>NFTs on the {chainLabel(DATA_CHAIN_ID)} testnet</p>
        </div>
        <div className="floaters">
          {collections.filter(c => c.image_url).slice(0, 3).map(c => (
            <Link key={c.contract_address} href={"/collection/" + c.contract_address} title={c.name || c.symbol || c.contract_address}>
              <Image src={c.image_url!} alt={c.name || c.symbol || "View collection"} fill unoptimized />
            </Link>
          ))}
        </div>
        <dl>
          {metrics.map(({ label, value, Icon }) => (
            <div key={label}>
              <dt><Icon size={15} />{label}</dt>
              <dd>{value?.toLocaleString("en-US") ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </header>
    </>
  )
}
