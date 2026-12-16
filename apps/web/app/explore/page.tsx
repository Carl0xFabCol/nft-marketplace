import { TopCols24 } from "@/components/features/collections/TopCols24"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { MarketOverview } from "@/components/features/collections/MarketOverview"
import { Suspense } from "react"

export const metadata = { title: "Explore" }

export default async function Explore() {
  const supabase = await getServerSupabase()
  const [all, daily] = await Promise.allSettled([
    CollectionService.getTopCollectionsByVolume(supabase, DATA_CHAIN_ID),
    CollectionService.getTopCollectionsByVolume24h(supabase, DATA_CHAIN_ID),
  ])

  return (
    <section className="frame discover">
      <Suspense fallback={<div className="market-overview"><h1>Explore</h1></div>}>
        <MarketOverview collections={all.status === "fulfilled" ? all.value : []} />
      </Suspense>
      <TopCols24
        initialCollections={all.status === "fulfilled" ? all.value : null}
        initialCollections24={daily.status === "fulfilled" ? daily.value : null}
      />
    </section>
  )
}
