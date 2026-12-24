import { HoverLink } from "@/components/ui/HoverLink"
import { Bone } from "@/components/ui/Skeleton"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatPercent } from "@/lib/uniswap/format"
import type { Market } from "@/services/pools.service"
import { Eth } from "./Eth"
import { TradedFigure } from "./TradedFigure"

/** null while it loads, or when the pools could not be read. */
export function PoolsOverview({ market }: { market: Market | null }) {
  const best = market?.pools.reduce<Market["pools"][number] | null>((top, pool) => ((pool.apr ?? 0) > (top?.apr ?? 0) ? pool : top), null)
  return (
    <header className="market-overview figures">
      <div>
        <h1>Pools</h1>
        <p>Uniswap v4 liquidity on the {chainLabel(DATA_CHAIN_ID)} testnet</p>
      </div>
      {market ? (
        <dl>
          <div><dt>Liquidity</dt><dd><Eth amount={market.pools.reduce((sum, { value }) => sum + (value ?? 0), 0)} /><small>In {market.pools.length} pools</small></dd></div>
          <TradedFigure label="Volume" traded={market.volume} />
          <TradedFigure label="Fees" traded={market.fees} />
          <div>
            <dt>Best APR</dt>
            <dd>{best?.apr ? <>{formatPercent(best.apr)}<small><HoverLink className="quiet" href={`/pools/${best.id}`}>{best.tokens[0].symbol} / {best.tokens[1].symbol}</HoverLink></small></> : "—"}</dd>
          </div>
        </dl>
      ) : (
        <dl>{["Liquidity", "Volume", "Fees", "Best APR"].map((label) => <div key={label}><dt>{label}</dt><dd><Bone>000.0 ETH</Bone><small /></dd></div>)}</dl>
      )}
    </header>
  )
}
