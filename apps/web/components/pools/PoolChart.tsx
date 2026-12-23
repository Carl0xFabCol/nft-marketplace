"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { Minus, Plus } from "lucide-react"
import { useChainReader } from "@/hooks/useChainReader"
import { Change } from "@/components/ui/Change"
import { UNISWAP_KEY } from "@/hooks/useUniswap"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatBrief, formatNumber } from "@/lib/uniswap/format"
import { fullRange, priceAtTick, priceFromSqrt, usableTick, type Range } from "@/lib/uniswap/math"
import { readLiquiditySteps, type LiquidityStep, type PoolState } from "@/lib/uniswap/pools"
import type { Token } from "@/lib/uniswap/tokens"
import { DAY, type PricePoint } from "@/lib/uniswap/trades"
import { priceUnit } from "./price"

const ROWS = 40
/** The least the chart shows above and below the price, in ticks, by tick spacing: 3%, 10%, 30% and 60%. */
const LEAST: Record<number, number> = { 1: 300, 10: 1000, 60: 2700, 200: 4700 }
/** The most: 65,000 times the price. */
const MOST = 110_000
/** Groups of 256 usable ticks read on each side, at the most. */
const MOST_WORDS = 24
/** Where the scale has a price, from top to bottom. */
const SCALE = [.06, .28, .5, .72, .94]

interface View {
  center: number
  /** Ticks from the center to the top and to the bottom. */
  half: number
}

interface Props {
  pool: PoolState
  tokens: readonly [Token, Token]
  /** Prices read as token0 for one token1. */
  inverted: boolean
  range: Range
  onRange: (range: Range) => void
  /** The price in the last days. Without it there is only the liquidity. */
  line?: PricePoint[]
}

/** The view that has room for the range and for where the price has been. */
function viewOf({ tick, key: { tickSpacing } }: PoolState, range: Range, line: PricePoint[] = []): View {
  const [min, max] = fullRange(tickSpacing)
  const edges = [range.tickLower, range.tickUpper].filter((edge) => edge > min && edge < max)
  const furthest = (ticks: number[]) => Math.max(0, ...ticks.map((each) => Math.abs(each - tick)))
  return { center: tick, half: Math.min(MOST, Math.max(LEAST[tickSpacing] ?? tickSpacing * 30, furthest(edges) * 1.2, furthest(line.map(([, each]) => each)) * 1.25)) }
}

/** The average liquidity of each row, from the lowest tick. */
function averages(steps: readonly LiquidityStep[], from: number, height: number): number[] {
  return Array.from({ length: ROWS }, (_, i) => {
    const [start, end] = [from + i * height, from + (i + 1) * height]
    return steps.reduce((sum, step) => sum + Number(step.liquidity) * Math.max(0, Math.min(end, step.to) - Math.max(start, step.from)), 0) / height
  })
}

function lasting(seconds: number) {
  const hours = Math.max(1, Math.round(seconds / 3600))
  if (hours === 1) return "hour"
  return hours < 40 ? `${hours} hours` : `${Math.round(hours / 24)} days`
}

/**
 * The price over time and, on the same scale, the liquidity at each price, laid as courses of
 * stone. The range is a band across both, with an edge to drag above and below.
 */
export function PoolChart({ pool, tokens, inverted, range, onRange, line }: Props) {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { tickSpacing } = pool.key
  const [view, setView] = useState(() => viewOf(pool, range, line))
  const [seen, setSeen] = useState(range)
  const [period, setPeriod] = useState<"day" | "week">("week")
  const [pointed, setPointed] = useState<{ time: number } | { row: number } | null>(null)
  const plot = useRef<HTMLDivElement>(null)

  // A range chosen elsewhere is brought into view. One being dragged must not move the scale under it.
  if (seen !== range) {
    setSeen(range)
    setView(viewOf(pool, range, line))
  }

  const from = view.center - view.half
  const height = (2 * view.half) / ROWS
  const words = Math.min(MOST_WORDS, Math.ceil(view.half / tickSpacing / 256))
  const { data: steps, isError } = useQuery({
    queryKey: [UNISWAP_KEY, "steps", pool.id, words],
    enabled: !!client,
    placeholderData: (before) => before,
    queryFn: () => readLiquiditySteps(client!, pool, words),
  })

  /** From 0 at the top to 1. Higher prices are above, whichever way round they are read. */
  const depth = (tick: number) => {
    const part = Math.min(1, Math.max(0, (tick - from) / (2 * view.half)))
    return inverted ? part : 1 - part
  }
  const tickAt = (part: number) => from + (inverted ? part : 1 - part) * 2 * view.half
  const shown = (price: number) => formatNumber(inverted ? 1 / price : price)
  const priceOf = (tick: number) => shown(priceAtTick(tick, tokens[0].decimals, tokens[1].decimals))
  const [min, max] = fullRange(tickSpacing)
  /** On the scale, where there is little room. */
  const mark = (tick: number) => { const price = priceAtTick(tick, tokens[0].decimals, tokens[1].decimals); return formatBrief(inverted ? 1 / price : price) }
  const edgePrice = (tick: number) => (tick <= min ? (inverted ? "∞" : "0") : tick >= max ? (inverted ? "0" : "∞") : mark(tick))
  const unit = priceUnit(tokens, inverted)
  const now = depth(pool.tick)

  const rows = steps && averages(steps, from, height)
  const tallest = Math.max(...(rows ?? [0]))
  const inRange = (row: number) => { const middle = from + (row + .5) * height; return middle >= range.tickLower && middle < range.tickUpper }

  // The line has a step at each swap: between two of them the price of a pool does not move.
  const end = line?.[line.length - 1][0] ?? 0
  const start = line ? Math.max(line[0][0], period === "day" ? end - DAY : 0) : 0
  const days = line ? Math.round((end - line[0][0]) / DAY) : 0
  const before = line?.findLast(([time]) => time <= start)
  const points = line && before ? [[start, before[1]] as PricePoint, ...line.filter(([time]) => time > start)] : []
  const across = (time: number) => ((time - start) / (end - start)) * 100
  const path = points.map(([time, tick], i) => (i ? `H${across(time).toFixed(2)}V${(depth(tick) * 100).toFixed(2)}` : `M0 ${(depth(tick) * 100).toFixed(2)}`)).join("")
  const change = points.length ? 1.0001 ** ((inverted ? -1 : 1) * (points[points.length - 1][1] - points[0][1])) - 1 : null
  const atPointer = pointed && "time" in pointed ? points.findLast(([time]) => time <= pointed.time) : undefined

  const move = (side: keyof Range, tick: number) => {
    const next = { ...range, [side]: usableTick(tick, tickSpacing) }
    if (next.tickLower >= next.tickUpper) return
    setSeen(next)
    onRange(next)
  }
  const drag = (side: keyof Range) => (event: PointerEvent<HTMLElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !plot.current) return
    const box = plot.current.getBoundingClientRect()
    move(side, tickAt(Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))))
  }
  const press = (side: keyof Range) => (event: KeyboardEvent) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    // From an edge without limit, the first step is the end of the chart.
    const at = Math.min(from + 2 * view.half, Math.max(from, range[side]))
    move(side, at + step * (inverted ? -1 : 1) * tickSpacing * (event.shiftKey ? 10 : 1))
  }
  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setPointed({ time: start + ((event.clientX - box.left) / box.width) * (end - start) })
  }
  const zoom = (factor: number) => setView({ ...view, half: Math.min(MOST, Math.max(tickSpacing * 8, view.half * factor)) })

  /** What a row holds: token0 above the price of the pool, and token1 below. */
  const holds = (row: number) => {
    const [low, high] = [1.0001 ** ((from + row * height) / 2), 1.0001 ** ((from + (row + 1) * height) / 2)]
    const above = from + (row + .5) * height > pool.tick
    const amount = (rows?.[row] ?? 0) * (above ? 1 / low - 1 / high : high - low)
    const token = tokens[above ? 0 : 1]
    return `${formatNumber(amount / 10 ** token.decimals)} ${token.symbol}`
  }
  const span = (row: number) => {
    const ends = [priceOf(from + row * height), priceOf(from + (row + 1) * height)]
    return (inverted ? ends.reverse() : ends).join(" to ")
  }

  const scale = SCALE.filter((part) => [now, depth(range.tickLower), depth(range.tickUpper)].every((other) => Math.abs(other - part) > .055))
  const edges = [range.tickLower, range.tickUpper].map(depth)
  const band = { top: `${Math.min(...edges) * 100}%`, height: `${Math.abs(edges[0] - edges[1]) * 100}%` }

  return (
    <figure className="strata" data-line={line ? "" : undefined}>
      <div className="strata-head">
        <p aria-live="off">
          {pointed && "row" in pointed ? <><b>{holds(pointed.row)}</b> at {span(pointed.row)} {unit}</>
            : atPointer && pointed && "time" in pointed ? <><b>{priceOf(atPointer[1])}</b> {unit}, {new Date(pointed.time * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</>
            : <><b>{shown(priceFromSqrt(pool.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals))}</b> {unit} <Change value={change} /></>}
        </p>
        {line && days > 1 && (
          <div className="period" role="group" aria-label="Time in the chart">
            <button type="button" aria-pressed={period === "day"} onClick={() => setPeriod("day")}>Day</button>
            <button type="button" aria-pressed={period === "week"} onClick={() => setPeriod("week")}>{days >= 7 ? "Week" : `${days} days`}</button>
          </div>
        )}
        <div className="zoom" role="group" aria-label="Prices in the chart">
          <button type="button" aria-label="Show fewer prices" onClick={() => zoom(1 / 1.6)}><Plus size={15} /></button>
          <button type="button" aria-label="Show more prices" onClick={() => zoom(1.6)}><Minus size={15} /></button>
        </div>
      </div>

      <div className="strata-plot" ref={plot} onPointerLeave={() => setPointed(null)}>
        <span className="band" style={band} />
        {line && (
          <div className="timeline" onPointerMove={point}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`Price over time, in ${unit}`}><path d={path} /></svg>
            {atPointer && pointed && "time" in pointed && <><span className="hair" style={{ left: `${across(pointed.time)}%` }} /><span className="dot" style={{ left: `${across(pointed.time)}%`, top: `${depth(atPointer[1]) * 100}%` }} /></>}
          </div>
        )}
        <div className="scale" aria-hidden>
          {scale.map((part) => <span key={part} style={{ top: `${part * 100}%` }}>{mark(tickAt(part))}</span>)}
          <span className="now" style={{ top: `${now * 100}%` }}>{mark(pool.tick)}</span>
        </div>
        <div className="courses">
          {rows
            ? rows.map((liquidity, row) => (
              <span
                key={row} style={{ order: inverted ? row : ROWS - row }} data-in={inRange(row) ? "" : undefined} data-pointed={pointed && "row" in pointed && pointed.row === row ? "" : undefined}
                onPointerEnter={() => setPointed({ row })}
              ><i style={{ width: `${liquidity > 0 ? Math.max(1.5, (liquidity / tallest) * 100) : 0}%` }} /></span>
            ))
            : <p className="note">{isError ? "The liquidity could not be read." : "Reading the liquidity…"}</p>}
        </div>
        <span className="now-line" style={{ top: `${now * 100}%` }} />
        {(["tickLower", "tickUpper"] as const).map((side) => (
          <button
            key={side} type="button" role="slider" className="edge" style={{ top: `${depth(range[side]) * 100}%` }}
            aria-label={(side === "tickLower") !== inverted ? "Lowest price" : "Highest price"} aria-orientation="vertical" aria-valuetext={`${edgePrice(range[side])} ${unit}`}
            aria-valuenow={range[side]} aria-valuemin={min} aria-valuemax={max}
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={drag(side)} onKeyDown={press(side)}
          ><b>{edgePrice(range[side])}</b></button>
        ))}
      </div>
      <figcaption>
        {line && <span>Price in the last {lasting(end - start)}</span>}
        <span className="key" data-in="">In your range</span><span className="key">Other liquidity</span>
      </figcaption>
    </figure>
  )
}
