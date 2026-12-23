// lib/uniswap/trades.ts
//
// What the swaps of the last week say: volumes, changes of price and charts. Everything here is a
// JS number, because it is only read. Money that moves is in bigint, in the other files.

import type { Hex } from "viem"
import type { Token } from "./tokens"

export const DAY = 86_400
export const WEEK = 7 * DAY

/**
 * One swap in a pool, or its opening, which sets a price and moves nothing. Amounts are in the
 * smallest units, and negative when the trader paid them.
 */
export interface Trade {
  pool: Hex
  block: number
  /** Epoch seconds. */
  time: number
  amount0: number
  amount1: number
  /** The price it left in the pool, as a tick with decimals. */
  tick: number
}

export const isOpening = ({ amount0, amount1 }: Trade) => amount0 === 0 && amount1 === 0

/** The swaps read, oldest first. Nothing is missing after `since`. */
export interface History {
  trades: Trade[]
  since: number
  now: number
}

/** Null when the history does not go back that far. */
export interface Traded {
  day: number | null
  dayBefore: number | null
  week: number | null
}

/** Blocks do not start on the second: a history this much shorter still counts as whole. */
const MARGIN = 900

/** Adds up `amountOf` each trade over the last day, the one before and the last week. */
export function addUp({ trades, since, now }: History, amountOf: (trade: Trade) => number): Traded {
  const between = (from: number, to: number) => {
    if (since > now - from + MARGIN) return null
    return trades.reduce((sum, trade) => (trade.time > now - from && trade.time <= now - to ? sum + amountOf(trade) : sum), 0)
  }
  return { day: between(DAY, 0), dayBefore: between(2 * DAY, DAY), week: between(WEEK, 0) }
}

export function sumTraded(all: readonly Traded[]): Traded {
  const total = (pick: (traded: Traded) => number | null) => all.reduce<number | null>((sum, traded) => {
    const amount = pick(traded)
    return sum === null || amount === null ? null : sum + amount
  }, 0)
  return { day: total(({ day }) => day), dayBefore: total(({ dayBefore }) => dayBefore), week: total(({ week }) => week) }
}

/** What the liquidity providers got from it. `fee` is that of the pool, in hundredths of a basis point. */
export function feesOf({ day, dayBefore, week }: Traded, fee: number): Traded {
  const part = (amount: number | null) => (amount === null ? null : (amount * fee) / 1_000_000)
  return { day: part(day), dayBefore: part(dayBefore), week: part(week) }
}

/** 0.05 is 5% more than before. Null when there is nothing to compare with. */
export const changeOf = (now: number | null, before: number | null) => (now === null || !before ? null : now / before - 1)

/** What the last days would add up to in a year. The week says more than the day, when it is known. */
export function inAYear({ day, week }: Traded): number | null {
  if (week !== null) return (week / 7) * 365
  return day === null ? null : day * 365
}

/** The tick of a pool `ago` seconds ago, or when it opened. Null when the history is too short to know. */
export function tickBefore({ trades, since, now }: History, currentTick: number, ago: number): number | null {
  if (since > now - ago + MARGIN) return null
  let last: number | null = null
  for (const trade of trades) {
    // Before the first swap known, the price it left is the closest thing to the one there was.
    if (trade.time > now - ago) return last ?? trade.tick
    last = trade.tick
  }
  // Nobody has traded since.
  return last ?? currentTick
}

/** A price in time: epoch seconds and tick. */
export type PricePoint = [time: number, tick: number]

/** The prices of a pool for a chart: one for each hour, and every ten minutes in the last day. */
export function priceLine({ trades, since, now }: History, currentTick: number): PricePoint[] {
  const points: PricePoint[] = []
  let slot = ""
  for (const trade of trades) {
    const { time, tick } = trade
    const minutes = time > now - DAY ? 10 : 60
    const next = isOpening(trade) ? "opening" : `${minutes}/${Math.floor(time / 60 / minutes)}`
    if (next === slot) points[points.length - 1] = [time, tick]
    else points.push([time, tick])
    slot = next
  }
  // A pool has no price before it opens.
  if (!trades.length || !isOpening(trades[0])) points.unshift([since, points[0]?.[1] ?? currentTick])
  points.push([now, currentTick])
  return points.map(([time, tick]) => [Math.round(time), Math.round(tick * 100) / 100])
}

interface Side {
  symbol: string
  amount: number
}

/** What a swap paid and received, to show it. */
export interface Exchange {
  pool: Hex
  time: number
  paid: Side
  received: Side
}

export function toExchange({ pool, time, amount0, amount1 }: Trade, [token0, token1]: readonly [Token, Token]): Exchange {
  const side = (token: Token, amount: number): Side => ({ symbol: token.symbol, amount: Math.abs(amount) / 10 ** token.decimals })
  const [first, second] = [side(token0, amount0), side(token1, amount1)]
  return amount0 < 0 ? { pool, time, paid: first, received: second } : { pool, time, paid: second, received: first }
}
