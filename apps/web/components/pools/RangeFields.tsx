"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import { formatNumber, formatPercent } from "@/lib/uniswap/format"
import { fullRange, priceAtTick, tickAtPrice, usableTick, type Range } from "@/lib/uniswap/math"
import type { Token } from "@/lib/uniswap/tokens"
import { priceUnit } from "./price"

export type Preset = "whole" | "wide" | "balanced" | "narrow"

/** How far each range goes from the price, by tick spacing: the lower the fee, the steadier the pair should be. */
const REACH: Record<number, Record<Exclude<Preset, "whole">, number> | undefined> = {
  1: { wide: .1, balanced: .05, narrow: .01 },
  10: { wide: .2, balanced: .1, narrow: .03 },
  60: { wide: .5, balanced: .25, narrow: .1 },
  200: { wide: .75, balanced: .5, narrow: .2 },
}
const reachOf = (tickSpacing: number) => REACH[tickSpacing] ?? REACH[60]!

/** The range that goes `part` below and above the current price, read the way round it is shown. */
export function rangeAround(tick: number, part: number, tickSpacing: number, inverted: boolean): Range {
  const below = Math.log(1 - part) / Math.log(1.0001)
  const above = Math.log(1 + part) / Math.log(1.0001)
  const tickLower = usableTick(tick + (inverted ? -above : below), tickSpacing)
  const tickUpper = usableTick(tick + (inverted ? -below : above), tickSpacing)
  // In a pool with wide steps, a narrow range can round to nothing.
  return tickLower < tickUpper ? { tickLower, tickUpper } : { tickLower: tickLower - tickSpacing, tickUpper: tickUpper + tickSpacing }
}

export function presetRange(preset: Preset, tick: number, tickSpacing: number, inverted: boolean): Range {
  if (preset !== "whole") return rangeAround(tick, reachOf(tickSpacing)[preset], tickSpacing, inverted)
  const [tickLower, tickUpper] = fullRange(tickSpacing)
  return { tickLower, tickUpper }
}

interface PresetsProps {
  tickSpacing: number
  /** Null for a range of one's own. */
  chosen: Preset | null
  onChoose: (preset: Preset) => void
  /** What the range would earn in a year, or null when it is not known. */
  aprOf: (preset: Preset) => number | null
  /** False where there is no chart to drag. */
  chart: boolean
}

/** The usual ranges, from the widest, with what each one earns. */
export function RangePresets({ tickSpacing, chosen, onChoose, aprOf, chart }: PresetsProps) {
  const reach = reachOf(tickSpacing)
  const presets: { preset: Preset; name: string; about: string }[] = [
    { preset: "whole", name: "Every price", about: "Never stops earning" },
    { preset: "wide", name: "Wide", about: `±${reach.wide * 100}%` },
    { preset: "balanced", name: "Balanced", about: `±${reach.balanced * 100}%` },
    { preset: "narrow", name: "Narrow", about: `±${reach.narrow * 100}%` },
  ]
  return (
    <div className="presets" role="group" aria-label="Price range">
      {presets.map(({ preset, name, about }) => {
        const apr = aprOf(preset)
        return (
          <button key={preset} type="button" aria-pressed={chosen === preset} onClick={() => onChoose(preset)}>
            <b>{name}</b><span>{about}</span>{apr !== null && <small>Est. APR {formatPercent(apr)}</small>}
          </button>
        )
      })}
      <p data-on={chosen === null ? "" : undefined}><b>Your own</b><span>{chart ? "Drag the edges on the chart" : "Type the two prices"}</span></p>
    </div>
  )
}

interface FieldsProps {
  tickSpacing: number
  tokens: readonly [Token, Token]
  inverted: boolean
  range: Range
  onChange: (range: Range) => void
}

/** The two prices of the range, to type them. */
export function RangeFields({ tickSpacing, tokens, inverted, range, onChange }: FieldsProps) {
  const [min, max] = fullRange(tickSpacing)
  const sides: { label: string; side: keyof Range }[] = [
    { label: "Lowest price", side: inverted ? "tickUpper" : "tickLower" },
    { label: "Highest price", side: inverted ? "tickLower" : "tickUpper" },
  ]
  const move = (side: keyof Range, next: number) => {
    const moved = { ...range, [side]: usableTick(next, tickSpacing) }
    if (moved.tickLower < moved.tickUpper) onChange(moved)
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {sides.map(({ label, side }) => {
        const up = inverted ? -1 : 1
        return (
          <PriceField
            // A new field when the range changes elsewhere, to show the new price.
            key={`${side}${range[side]}`} label={label}
            price={range[side] <= min ? (inverted ? Infinity : 0) : range[side] >= max ? (inverted ? 0 : Infinity) : pricesAt(range[side], tokens, inverted)}
            unit={priceUnit(tokens, inverted)}
            onStep={(direction) => move(side, range[side] + direction * up * tickSpacing)}
            onPrice={(price) => move(side, tickAtPrice(inverted ? 1 / price : price, tokens[0].decimals, tokens[1].decimals))}
          />
        )
      })}
    </div>
  )
}

function pricesAt(tick: number, [token0, token1]: readonly [Token, Token], inverted: boolean) {
  const price = priceAtTick(tick, token0.decimals, token1.decimals)
  return inverted ? 1 / price : price
}

function PriceField({ label, price, unit, onStep, onPrice }: { label: string; price: number; unit: string; onStep: (direction: 1 | -1) => void; onPrice: (price: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    const value = Number(text?.replaceAll(",", ""))
    if (text !== null && value > 0) onPrice(value)
    setText(null)
  }
  return (
    <div className="price-field">
      <span className="note">{label}</span>
      <div>
        <button type="button" aria-label={`Lower the ${label.toLowerCase()}`} onClick={() => onStep(-1)}><Minus size={15} /></button>
        <input
          inputMode="decimal" autoComplete="off" aria-label={`${label}, ${unit}`} value={text ?? formatNumber(price)} maxLength={30}
          onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit() } }}
        />
        <button type="button" aria-label={`Raise the ${label.toLowerCase()}`} onClick={() => onStep(1)}><Plus size={15} /></button>
      </div>
      <span className="note">{unit}</span>
    </div>
  )
}
