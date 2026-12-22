"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { usePublicClient } from "wagmi"
import { UNISWAP_KEY } from "@/hooks/useUniswap"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatNumber } from "@/lib/uniswap/format"
import { priceAtTick, priceFromSqrt, usableTick, type Range } from "@/lib/uniswap/math"
import { readLiquiditySteps, type LiquidityStep, type PoolState } from "@/lib/uniswap/pools"
import type { Token } from "@/lib/uniswap/tokens"

const COLUMNS = 44
/** How far from the current price the chart goes, in ticks, by tick spacing: about 5%, 30%, 2x and 4x. */
const REACH: Record<number, number> = { 1: 500, 10: 2600, 60: 7000, 200: 14000 }

interface Props {
  pool: PoolState
  tokens: readonly [Token, Token]
  /** Prices read as token0 for one token1. */
  inverted: boolean
  /** The range being chosen, with handles to move it. */
  range?: Range
  onChange?: (range: Range) => void
}

/** The average liquidity of each column, against the tallest. */
function heights(steps: readonly LiquidityStep[], from: number, width: number): number[] {
  const columns = Array.from({ length: COLUMNS }, (_, i) => {
    const [start, end] = [from + i * width, from + (i + 1) * width]
    return steps.reduce((sum, step) => sum + Number(step.liquidity) * Math.max(0, Math.min(end, step.to) - Math.max(start, step.from)), 0) / width
  })
  const tallest = Math.max(...columns)
  return columns.map((column) => (tallest > 0 ? column / tallest : 0))
}

/** How much liquidity there is at each price: a colonnade that stands on the ledge. */
export function LiquidityChart({ pool, tokens, inverted, range, onChange }: Props) {
  const client = usePublicClient({ chainId: DATA_CHAIN_ID })
  const { tickSpacing } = pool.key
  const reach = REACH[tickSpacing] ?? tickSpacing * 100
  const { data: steps, isError } = useQuery({
    queryKey: [UNISWAP_KEY, "steps", pool.id],
    enabled: !!client,
    queryFn: () => readLiquiditySteps(client!, pool, Math.ceil(reach / tickSpacing / 256)),
  })
  const plot = useRef<HTMLDivElement>(null)
  const [pointed, setPointed] = useState<number | null>(null)

  const from = pool.tick - reach
  const width = (2 * reach) / COLUMNS
  // Inverted prices grow the other way, so the chart is mirrored.
  const place = (tick: number) => {
    const part = Math.min(1, Math.max(0, (tick - from) / (2 * reach)))
    return inverted ? 1 - part : part
  }
  const shown = (price: number) => formatNumber(inverted ? 1 / price : price)
  const priceOf = (tick: number) => shown(priceAtTick(tick, tokens[0].decimals, tokens[1].decimals))
  /** Two ticks as prices, the lower price first. */
  const pricesOf = (low: number, high: number) => (inverted ? [priceOf(high), priceOf(low)] : [priceOf(low), priceOf(high)])
  const [lowest, highest] = pricesOf(from, pool.tick + reach)
  const unit = inverted ? `${tokens[0].symbol} per ${tokens[1].symbol}` : `${tokens[1].symbol} per ${tokens[0].symbol}`
  const columns = steps && heights(steps, from, width)
  const inRange = (i: number) => {
    const middle = from + (i + .5) * width
    return !range || (middle >= range.tickLower && middle < range.tickUpper)
  }

  const move = (side: keyof Range, tick: number) => {
    if (!range || !onChange) return
    const snapped = usableTick(tick, tickSpacing)
    if (side === "tickLower" && snapped < range.tickUpper) onChange({ ...range, tickLower: snapped })
    if (side === "tickUpper" && snapped > range.tickLower) onChange({ ...range, tickUpper: snapped })
  }
  const drag = (side: keyof Range) => (event: PointerEvent<HTMLElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !plot.current) return
    const box = plot.current.getBoundingClientRect()
    const part = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    move(side, from + (inverted ? 1 - part : part) * 2 * reach)
  }
  const press = (side: keyof Range) => (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
    if (!step || !range) return
    event.preventDefault()
    move(side, range[side] + step * (inverted ? -1 : 1) * tickSpacing * (event.shiftKey ? 10 : 1))
  }

  return (
    <figure className="colonnade" aria-label={`Liquidity by price, in ${unit}`}>
      <div className="plot" ref={plot} onPointerLeave={() => setPointed(null)}>
        <span className="now" style={{ left: `${place(pool.tick) * 100}%` }}><b>{shown(priceFromSqrt(pool.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals))}</b></span>
        {columns?.map((height, i) => (
          <span
            key={i} className="column" data-in={inRange(i) ? "" : undefined} data-pointed={pointed === i ? "" : undefined}
            style={{ order: inverted ? COLUMNS - i : i }} onPointerEnter={() => setPointed(i)}
          ><i style={{ height: `${height > 0 ? Math.max(1.5, height * 100) : 0}%` }} /></span>
        ))}
        {!columns && <p className="note m-auto">{isError ? "The liquidity of this pool could not be read." : "Reading the liquidity of the pool…"}</p>}
        {range && onChange && (["tickLower", "tickUpper"] as const).map((side) => (
          <button
            key={side} type="button" role="slider" className="handle" style={{ left: `${place(range[side]) * 100}%` }}
            aria-label={(side === "tickLower") !== inverted ? "Lowest price" : "Highest price"} aria-valuetext={`${priceOf(range[side])} ${unit}`}
            aria-valuenow={range[side]} aria-valuemin={-887272} aria-valuemax={887272}
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={drag(side)} onKeyDown={press(side)}
          />
        ))}
      </div>
      <figcaption>
        <span>{lowest}</span>
        <span>{pointed === null ? unit : pricesOf(from + pointed * width, from + (pointed + 1) * width).join(" to ")}</span>
        <span>{highest}</span>
      </figcaption>
    </figure>
  )
}
