import "../../bays.css"
import "../../swap.css"
import "../../pools.css"
import type { Metadata } from "next"
import { PoolExplorer } from "@/components/pools/PoolExplorer"
import { PoolsOverview } from "@/components/pools/PoolsOverview"
import { Positions } from "@/components/pools/Positions"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"
import { orNullInBuild } from "@/lib/supabase/public"
import { PoolService } from "@/services/pools.service"

export const metadata: Metadata = { title: "Pools", description: "Explore the Uniswap v4 pools of the Sepolia testnet, and provide liquidity to them." }

// Prerendered, and rendered again in the background at most once a minute.
export const revalidate = 60

export default async function PoolsPage() {
  const market = await orNullInBuild(PoolService.getMarket())
  return (
    <section className="frame discover">
      <RefreshWhenOld renderedAt={market?.readAt ?? 0} />
      <PoolsOverview market={market} />
      <PoolExplorer market={market} />
      <Positions prices={market?.prices ?? {}} />
    </section>
  )
}
