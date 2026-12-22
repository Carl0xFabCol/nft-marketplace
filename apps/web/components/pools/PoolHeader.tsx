import { ArrowRightLeft } from "lucide-react"
import { HoverLink } from "@/components/ui/HoverLink"
import { PairMark } from "@/components/ui/Emblem"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { Bone } from "@/components/ui/Skeleton"
import { formatNumber } from "@/lib/uniswap/format"
import { feeLabel } from "@/lib/uniswap/pools"
import { pairPath } from "@/lib/uniswap/tokens"
import type { PoolSummary } from "@/services/pools.service"
import { Eth, readablePrice } from "./PoolTable"

/** null while it loads. */
export function PoolHeader({ pool }: { pool: PoolSummary | null }) {
  if (!pool) {
    return (
      <header className="market-overview pool-head">
        <div><h1><Bone>ETH / USDC</Bone></h1><p><Bone>Uniswap v4 pool with a 0.3% fee</Bone></p></div>
        <dl>{["Price", "Liquidity", "24h volume"].map((label) => <div key={label}><dt>{label}</dt><dd><Bone>000.0 ETH</Bone></dd></div>)}</dl>
      </header>
    )
  }
  const { tokens, price, reserves, value, volume, key } = pool
  const shown = readablePrice(price, tokens)
  return (
    <header className="market-overview pool-head">
      <div>
        <h1><PairMark tokens={tokens} /> {tokens[0].symbol} / {tokens[1].symbol}</h1>
        <p>
          Uniswap v4 pool with a {feeLabel(key.fee)} fee
          <HoverLink className="quiet ml-4" href={`/swap/${pairPath(...tokens)}`}><ArrowRightLeft size={14} className="inline mr-1" />Swap</HoverLink>
        </p>
      </div>
      <dl>
        <div><dt>Price</dt><dd>{formatNumber(shown.value)}<small>{shown.unit}</small></dd></div>
        <div>
          <dt>Liquidity</dt>
          <dd><Eth amount={value} /><small>{formatNumber(reserves[0])} {tokens[0].symbol} and {formatNumber(reserves[1])} {tokens[1].symbol}</small></dd>
        </div>
        <div><dt>24h volume</dt><dd><Eth amount={volume} />{volume !== null && <small>{formatNumber((volume * key.fee) / 1_000_000)} <NativeSymbol /> in fees</small>}</dd></div>
      </dl>
    </header>
  )
}
