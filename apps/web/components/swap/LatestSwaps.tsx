import { Activity, ArrowRight } from "lucide-react"
import { Ago } from "@/components/ui/Ago"
import { TokenMark } from "@/components/ui/Emblem"
import { HoverLink } from "@/components/ui/HoverLink"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { formatNumber } from "@/lib/uniswap/format"
import type { Market } from "@/services/pools.service"

/** The last swaps anybody made in the pools of the app. */
export function LatestSwaps({ market }: { market: Market | null }) {
  const day = market?.volume.day ?? null
  return (
    <aside className="sales-strip" aria-label="Latest swaps">
      <strong><Activity size={15} /> Latest swaps</strong>
      {day !== null && <span className="text-(--muted) max-sm:hidden">{formatNumber(day)} <NativeSymbol /> in 24h</span>}
      <div className="no-scrollbar">
        {market?.latest.map(({ pool, time, paid, received }, i) => (
          <HoverLink key={`${pool}${time}${i}`} href={`/pools/${pool}`} style={{ animationDelay: `${i * 60}ms` }}>
            <TokenMark token={received} />
            {formatNumber(paid.amount)} {paid.symbol} <ArrowRight size={12} aria-label="for" /> <b>{formatNumber(received.amount)} {received.symbol}</b> <Ago time={time} />
          </HoverLink>
        ))}
      </div>
    </aside>
  )
}
