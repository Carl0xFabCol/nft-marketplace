import { describe, expect, it } from "vitest"
import type { Hex } from "viem"
import { NATIVE, TOKENS } from "./tokens"
import { addUp, changeOf, DAY, inAYear, priceLine, sumTraded, tickBefore, toExchange, WEEK, type History, type Trade } from "./trades"

const NOW = 2_000_000_000
const POOL: Hex = "0x01"
const trade = (ago: number, tick = 0, amount0 = -1): Trade => ({ pool: POOL, block: 0, time: NOW - ago, amount0, amount1: 1, tick })
const history = (trades: Trade[], length = WEEK): History => ({ trades, since: NOW - length, now: NOW })
const count = (from: History) => addUp(from, () => 1)

describe("what was traded", () => {
  const trades = [trade(6 * DAY), trade(1.5 * DAY), trade(1.2 * DAY), trade(3600), trade(0)]

  it("is added up by day and by week", () => {
    expect(count(history(trades))).toEqual({ day: 2, dayBefore: 2, week: 5 })
  })

  it("is unknown for the time that could not be read", () => {
    expect(count(history(trades, 1.6 * DAY))).toEqual({ day: 2, dayBefore: null, week: null })
    expect(count(history([], 0))).toEqual({ day: null, dayBefore: null, week: null })
  })

  it("is zero, not unknown, when nobody traded", () => {
    expect(count(history([]))).toEqual({ day: 0, dayBefore: 0, week: 0 })
  })

  it("adds up between pools only when all of them are known", () => {
    expect(sumTraded([{ day: 1, dayBefore: 2, week: 3 }, { day: 10, dayBefore: null, week: 30 }])).toEqual({ day: 11, dayBefore: null, week: 33 })
  })

  it("goes on for a year at the pace of the week, or else of the day", () => {
    expect(inAYear({ day: 100, dayBefore: 0, week: 7 })).toBe(365)
    expect(inAYear({ day: 2, dayBefore: null, week: null })).toBe(730)
    expect(inAYear({ day: null, dayBefore: null, week: null })).toBeNull()
  })

  it("changes against the day before", () => {
    expect(changeOf(15, 10)).toBeCloseTo(.5)
    expect(changeOf(15, 0)).toBeNull()
    expect(changeOf(null, 10)).toBeNull()
  })
})

describe("the price in the past", () => {
  it("is what the last swap before that moment left", () => {
    expect(tickBefore(history([trade(3 * DAY, 10), trade(2 * DAY, 20), trade(60, 30)]), 30, DAY)).toBe(20)
  })

  it("is the current one when nobody has traded since", () => {
    expect(tickBefore(history([]), 42, DAY)).toBe(42)
    expect(tickBefore(history([trade(3 * DAY, 10)]), 10, DAY)).toBe(10)
  })

  it("is unknown when the history is shorter", () => {
    expect(tickBefore(history([trade(60, 30)], DAY / 2), 30, DAY)).toBeNull()
  })
})

describe("the line of a chart", () => {
  it("goes from the start of the history to now", () => {
    expect(priceLine(history([trade(3 * DAY, 10.123456)]), 12)).toEqual([[NOW - WEEK, 10.12], [NOW - 3 * DAY, 10.12], [NOW, 12]])
    expect(priceLine(history([]), 5)).toEqual([[NOW - WEEK, 5], [NOW, 5]])
  })

  it("starts when the pool opens, at the price it opened", () => {
    const opening = { ...trade(3600, 80), amount0: 0, amount1: 0 }
    expect(priceLine(history([opening, trade(3590, 60)]), 60)).toEqual([[NOW - 3600, 80], [NOW - 3590, 60], [NOW, 60]])
    expect(tickBefore(history([opening, trade(3590, 60)]), 60, DAY)).toBe(80)
  })

  it("keeps the last price of each stretch", () => {
    const start = Math.floor((NOW - 3 * DAY) / 3600) * 3600
    const at = (time: number, tick: number) => ({ ...trade(0, tick), time })
    const line = priceLine(history([at(start, 1), at(start + 60, 2), at(start + 3599, 3), at(start + 3600, 4)]), 4)
    expect(line.map(([, tick]) => tick)).toEqual([3, 3, 4, 4])
  })

  it("stays short however many swaps there are", () => {
    const trades = Array.from({ length: 20_000 }, (_, i) => trade(WEEK - i * (WEEK / 20_000), i))
    expect(priceLine(history(trades), 0).length).toBeLessThan(300)
  })
})

it("says what each swap paid and received", () => {
  const usdc = TOKENS.find(({ symbol }) => symbol === "USDC")!
  const swap = { pool: POOL, block: 0, time: NOW, amount0: -1e18, amount1: 2500e6, tick: 0 }
  expect(toExchange(swap, [NATIVE, usdc])).toEqual({ pool: POOL, time: NOW, paid: { symbol: "ETH", amount: 1 }, received: { symbol: "USDC", amount: 2500 } })
  expect(toExchange({ ...swap, amount0: 1e18, amount1: -2500e6 }, [NATIVE, usdc]).paid).toEqual({ symbol: "USDC", amount: 2500 })
})
