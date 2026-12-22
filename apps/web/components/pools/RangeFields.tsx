"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import { formatNumber } from "@/lib/uniswap/format"
import { fullRange, priceAtTick, tickAtPrice, usableTick, type Range } from "@/lib/uniswap/math"
import type { Token } from "@/lib/uniswap/tokens"

const PRESETS = [
  { label: "±5%", part: 0.05 },
  { label: "±10%", part: 0.1 },
  { label: "±25%", part: 0.25 },
  { label: "±50%", part: 0.5 },
]

/** The range that goes `part` below and above the current price, read the way round it is shown. */
export function rangeAround(tick: number, part: number, tickSpacing: number, inverted: boolean): Range {
  const below = Math.log(1 - part) / Math.log(1.0001)
  const above = Math.log(1 + part) / Math.log(1.0001)
  const tickLower = usableTick(tick + (inverted ? -above : below), tickSpacing)
  const tickUpper = usableTick(tick + (inverted ? -below : above), tickSpacing)
  // In a pool with wide steps, a narrow range can round to nothing.
  return tickLower < tickUpper ? { tickLower, tickUpper } : { tickLower: tickLower - tickSpacing, tickUpper: tickUpper + tickSpacing }
}

export function wholeRange(tickSpacing: number): Range {
  const [tickLower, tickUpper] = fullRange(tickSpacing)
  return { tickLower, tickUpper }
}

const same = (a: Range, b: Range) => a.tickLower === b.tickLower && a.tickUpper === b.tickUpper

interface Props {
  tick: number
  tickSpacing: number
  tokens: readonly [Token, Token]
  inverted: boolean
  range: Range
  onChange: (range: Range) => void
}

/** The prices between which the liquidity works, from a preset or typed. */
export function RangeFields({ tick, tickSpacing, tokens, inverted, range, onChange }: Props) {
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
    <div className="grid gap-4">
      <div className="choices" role="group" aria-label="Price range">
        <button type="button" aria-pressed={same(range, wholeRange(tickSpacing))} onClick={() => onChange(wholeRange(tickSpacing))}>Every price</button>
        {PRESETS.map(({ label, part }) => {
          const preset = rangeAround(tick, part, tickSpacing, inverted)
          return <button key={label} type="button" aria-pressed={same(range, preset)} onClick={() => onChange(preset)}>{label}</button>
        })}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {sides.map(({ label, side }) => {
          const up = inverted ? -1 : 1
          return (
            <PriceField
              // A new field when the range changes elsewhere, to show the new price.
              key={`${side}${range[side]}`} label={label}
              price={range[side] <= min ? (inverted ? Infinity : 0) : range[side] >= max ? (inverted ? 0 : Infinity) : pricesAt(range[side], tokens, inverted)}
              unit={inverted ? `${tokens[0].symbol} per ${tokens[1].symbol}` : `${tokens[1].symbol} per ${tokens[0].symbol}`}
              onStep={(direction) => move(side, range[side] + direction * up * tickSpacing)}
              onPrice={(price) => move(side, tickAtPrice(inverted ? 1 / price : price, tokens[0].decimals, tokens[1].decimals))}
            />
          )
        })}
      </div>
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
