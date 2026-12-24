import "../../../bays.css"
import "../../../swap.css"
import "../../../pools.css"
import { cache } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { OtherPools, PoolAbout } from "@/components/pools/PoolAbout"
import { PoolHeader } from "@/components/pools/PoolHeader"
import { PositionEditor } from "@/components/pools/PositionEditor"
import { Positions } from "@/components/pools/Positions"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"
import { FEE_TIERS, feeLabel } from "@/lib/uniswap/pools"
import { PoolService } from "@/services/pools.service"

interface Props {
  params: Promise<{ poolId: string }>
}

// Rendered on the first visit to each pool, and again in the background at most once a minute.
export const revalidate = 60
export const generateStaticParams = () => []

/** Once for the page and its title. */
const getPool = cache(async (params: Props["params"]) => PoolService.getPool((await params).poolId))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pool = (await getPool(params))?.pool
  return { title: pool ? `${pool.tokens[0].symbol} / ${pool.tokens[1].symbol} ${feeLabel(pool.key.fee)}` : "Pool not found" }
}

export default async function PoolPage({ params }: Props) {
  const detail = await getPool(params)
  if (!detail) notFound()
  const { pool, state, line, others, prices, readAt } = detail
  const { fee, tickSpacing } = pool.key
  return (
    <section className="frame discover">
      <RefreshWhenOld renderedAt={readAt} />
      <PoolHeader pool={pool} />
      <PositionEditor
        tokens={pool.tokens} tier={FEE_TIERS.find((tier) => tier.fee === fee && tier.tickSpacing === tickSpacing) ?? { fee, tickSpacing }}
        known={{ state, readAt, line, yearlyFees: pool.yearlyFees }}
        after={<><Positions poolId={pool.id} prices={prices} /><PoolAbout pool={pool} /><OtherPools pools={others} /></>}
      />
    </section>
  )
}
