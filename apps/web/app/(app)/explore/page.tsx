import { TopCols24 } from "@/components/features/collections/TopCols24"
import { CollectionService } from "@/services/collections.service"
import { orNullInBuild, publicSupabase } from "@/lib/supabase/public"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { MarketOverview } from "@/components/features/collections/MarketOverview"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"

export const metadata = { title: "Explore" }

// Prerendered, and rendered again in the background at most every 30 seconds.
export const revalidate = 30

export default async function Explore() {
  const [all, daily, overview] = await Promise.all([
    orNullInBuild(CollectionService.getTopCollectionsByVolume(publicSupabase, DATA_CHAIN_ID)),
    orNullInBuild(CollectionService.getTopCollectionsByVolume24h(publicSupabase, DATA_CHAIN_ID)),
    orNullInBuild(CollectionService.getOverview(publicSupabase, DATA_CHAIN_ID)),
  ])
  // eslint-disable-next-line react-hooks/purity -- a server component runs once for each version of the page
  const renderedAt = Date.now()

  return (
    <section className="frame discover">
      <RefreshWhenOld renderedAt={renderedAt} />
      <MarketOverview overview={overview} collections={all ?? []} />
      <TopCols24 initialCollections={all} initialCollections24={daily} />
    </section>
  )
}
