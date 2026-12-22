import { ChevronRight, Plus } from "lucide-react"
import { EmptyState } from "@/components/ui/EmptyState"
import { HoverLink } from "@/components/ui/HoverLink"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { PairMark } from "@/components/ui/Emblem"
import { Bone } from "@/components/ui/Skeleton"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatNumber } from "@/lib/uniswap/format"
import { feeLabel } from "@/lib/uniswap/pools"
import type { Token } from "@/lib/uniswap/tokens"
import type { PoolSummary } from "@/services/pools.service"

/** The price the way round that gives a number above one: "47,461 USDC per ETH". */
export function readablePrice(price: number, [token0, token1]: readonly [Token, Token]) {
  return price >= 1 ? { value: price, unit: `${token1.symbol} per ${token0.symbol}` } : { value: 1 / price, unit: `${token0.symbol} per ${token1.symbol}` }
}

export function Eth({ amount }: { amount: number | null }) {
  return amount === null ? "—" : <>{formatNumber(amount)} <NativeSymbol className="unit" /></>
}

/** null while it loads, or when the pools could not be read. */
export function PoolsOverview({ pools }: { pools: PoolSummary[] | null }) {
  const total = (pick: (pool: PoolSummary) => number | null) => pools?.length ? pools.reduce((sum, pool) => sum + (pick(pool) ?? 0), 0) : null
  const volumes = pools?.some((pool) => pool.volume !== null)
  return (
    <header className="market-overview">
      <div>
        <h1>Pools</h1>
        <p>Uniswap v4 liquidity on the {chainLabel(DATA_CHAIN_ID)} testnet</p>
      </div>
      <dl>
        <div><dt>Pools</dt><dd>{pools ? pools.length : "—"}</dd></div>
        <div><dt>Liquidity</dt><dd><Eth amount={total((pool) => pool.value)} /></dd></div>
        <div><dt>24h volume</dt><dd>{volumes ? <Eth amount={total((pool) => pool.volume)} /> : "—"}</dd></div>
      </dl>
    </header>
  )
}

export function PoolsHead() {
  return (
    <div className="ranking-head">
      <h2>All pools</h2>
      <HoverLink className="action ml-auto!" href="/pools/new"><Plus size={17} /> New position</HoverLink>
    </div>
  )
}

function Labels() {
  return <div className="market-row labels"><span>#</span><span>Pool</span><span>Price</span><span>Liquidity</span><span>24h volume</span><span>24h fees</span></div>
}

export function PoolTable({ pools }: { pools: PoolSummary[] | null }) {
  if (!pools?.length) return <EmptyState art="search">{pools ? "No pools yet" : "The pools could not be read. Reload the page to try again."}</EmptyState>
  return (
    <div className="market-table pool-table">
      <Labels />
      {pools.map(({ id, key, tokens, price, value, volume }, index) => {
        const shown = readablePrice(price, tokens)
        return (
          <HoverLink className="market-row" key={id} href={`/pools/${id}`}>
            <span>{index + 1}</span>
            <span className="collection-id">
              <PairMark tokens={tokens} />
              <span className="truncate">{tokens[0].symbol} / {tokens[1].symbol}<small>{feeLabel(key.fee)} fee</small></span>
            </span>
            <span>{formatNumber(shown.value)} <span className="unit">{shown.unit}</span></span>
            <span><Eth amount={value} /></span>
            <span><Eth amount={volume} /></span>
            <span><Eth amount={volume === null ? null : volume * key.fee / 1_000_000} /></span>
            <ChevronRight size={16} />
          </HoverLink>
        )
      })}
    </div>
  )
}

export function PoolTableSkeleton() {
  return (
    <div className="market-table pool-table">
      <Labels />
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div className="market-row" key={index}>
          <span>{index + 1}</span>
          <span className="collection-id"><PairMark tokens={[{ symbol: " " }, { symbol: " " }]} /><span><Bone>ETH / USDC</Bone><small><Bone>0.3% fee</Bone></small></span></span>
          <span><Bone>00,000 <span className="unit">USDC per ETH</span></Bone></span>
          <span><Bone>000.0 <span className="unit">ETH</span></Bone></span>
          <span><Bone>0.000 <span className="unit">ETH</span></Bone></span>
          <span><Bone>0.000 <span className="unit">ETH</span></Bone></span>
          <ChevronRight size={16} />
        </div>
      ))}
    </div>
  )
}
