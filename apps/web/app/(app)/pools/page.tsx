import "../../bays.css"
import "../../pools.css"
import type { Metadata } from "next"
import { PoolsHead, PoolsOverview, PoolTable } from "@/components/pools/PoolTable"
import { Positions } from "@/components/pools/Positions"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"
import { orNullInBuild } from "@/lib/supabase/public"
import { PoolService } from "@/services/pools.service"

export const metadata: Metadata = { title: "Pools", description: "Explore the Uniswap v4 pools of the Sepolia testnet, and provide liquidity to them." }

// Prerendered, and rendered again in the background at most once a minute.
export const revalidate = 60

export default async function PoolsPage() {
  const pools = await orNullInBuild(PoolService.getPools())
  // eslint-disable-next-line react-hooks/purity -- a server component runs once for each version of the page
  const renderedAt = Date.now()
  return (
    <section className="frame discover">
      <RefreshWhenOld renderedAt={renderedAt} />
      <PoolsOverview pools={pools} />
      <Positions />
      <PoolsHead />
      <PoolTable pools={pools} />
    </section>
  )
}
