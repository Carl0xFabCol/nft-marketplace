import { ChevronRight } from "lucide-react"
import { PairMark } from "@/components/ui/Emblem"
import { HoverLink } from "@/components/ui/HoverLink"
import { Bone } from "@/components/ui/Skeleton"
import { formatNumber, formatPercent } from "@/lib/uniswap/format"
import { feeLabel } from "@/lib/uniswap/pools"
import { feesOf } from "@/lib/uniswap/trades"
import type { PoolSummary } from "@/services/pools.service"
import { Eth } from "./Eth"
import { TradedFigure } from "./TradedFigure"

/** null while it loads. */
export function PoolHeader({ pool }: { pool: PoolSummary | null }) {
  const name = pool ? `${pool.tokens[0].symbol} / ${pool.tokens[1].symbol}` : <Bone>ETH / USDC</Bone>
  return (
    <>
      <nav className="crumbs" aria-label="Where you are"><HoverLink href="/pools">Pools</HoverLink><ChevronRight size={14} /><span>{name}</span></nav>
      <header className="market-overview figures pool-head">
        <div>
          <h1>{pool && <PairMark tokens={pool.tokens} />} {name}</h1>
          <p>{pool ? `Uniswap v4 pool with a ${feeLabel(pool.key.fee)} fee` : <Bone>Uniswap v4 pool with a 0.3% fee</Bone>}</p>
        </div>
        {pool ? (
          <dl>
            <div><dt>Liquidity</dt><dd><Eth amount={pool.value} /><small>{formatNumber(pool.reserves[0])} {pool.tokens[0].symbol} and {formatNumber(pool.reserves[1])} {pool.tokens[1].symbol}</small></dd></div>
            <TradedFigure label="Volume" traded={pool.volume} />
            <TradedFigure label="Fees" traded={feesOf(pool.volume, pool.key.fee)} />
            <div><dt>Pool APR</dt><dd>{pool.apr === null ? "—" : formatPercent(pool.apr)}<small>To all its liquidity</small></dd></div>
          </dl>
        ) : (
          <dl>{["Liquidity", "Volume", "Fees", "Pool APR"].map((label) => <div key={label}><dt>{label}</dt><dd><Bone>000.0 ETH</Bone><small /></dd></div>)}</dl>
        )}
      </header>
    </>
  )
}
