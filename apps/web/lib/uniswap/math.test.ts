import { describe, expect, it } from "vitest"
import {
  amountsForLiquidity, feesOwed, fullRange, liquidityForAmounts, MAX_SQRT_PRICE, MAX_TICK, maxDeposit, MIN_SQRT_PRICE, MIN_TICK,
  minWithdrawal, pairedAmount, priceAtTick, priceFromSqrt, rangeApr, sqrtPriceAtTick, sqrtPriceFromText, tickAtPrice, tickAtSqrtPrice, usableTick,
} from "./math"

const Q96 = 1n << 96n
const ETHER = 10n ** 18n

describe("ticks", () => {
  // Values of TickMath.sol.
  it.each([
    [0, Q96],
    [MIN_TICK, MIN_SQRT_PRICE],
    [MAX_TICK, MAX_SQRT_PRICE],
    [50, 79426470787362580746886972461n],
    [-50, 79030349367926598376800521322n],
    [250000, 21246587762933397357449903968194344n],
    [-250000, 295440463448801648376846n],
  ])("tick %i has the price of the contract", (tick, price) => {
    expect(sqrtPriceAtTick(tick)).toBe(price)
  })

  it("goes from a price back to its tick", () => {
    for (const tick of [MIN_TICK, -500001, -887, -1, 0, 1, 60, 168642, 887271]) {
      expect(tickAtSqrtPrice(sqrtPriceAtTick(tick))).toBe(tick)
      if (tick > MIN_TICK) expect(tickAtSqrtPrice(sqrtPriceAtTick(tick) - 1n)).toBe(tick - 1)
    }
    expect(tickAtSqrtPrice(MAX_SQRT_PRICE - 1n)).toBe(MAX_TICK - 1)
  })

  it("refuses ticks and prices out of range", () => {
    expect(() => sqrtPriceAtTick(MAX_TICK + 1)).toThrow(RangeError)
    expect(() => sqrtPriceAtTick(0.5)).toThrow(RangeError)
    expect(() => tickAtSqrtPrice(MIN_SQRT_PRICE - 1n)).toThrow(RangeError)
  })

  it("rounds to ticks a position can use", () => {
    expect(fullRange(60)).toEqual([-887220, 887220])
    expect(fullRange(1)).toEqual([MIN_TICK, MAX_TICK])
    expect(usableTick(89, 60)).toBe(60)
    expect(usableTick(91, 60)).toBe(120)
    expect(usableTick(-MAX_TICK, 200)).toBe(-887200)
  })
})

describe("prices", () => {
  it("reads a price exactly", () => {
    expect(sqrtPriceFromText("1", 18, 18)).toBe(Q96)
    expect(sqrtPriceFromText("4", 18, 18)).toBe(2n * Q96)
    expect(sqrtPriceFromText(".25", 18, 18)).toBe(Q96 / 2n)
    // 1 ETH = 2,500 USDC, whose units are 12 decimals apart.
    expect(priceFromSqrt(sqrtPriceFromText("2500", 18, 6)!, 18, 6)).toBeCloseTo(2500, 6)
    expect(priceFromSqrt(sqrtPriceFromText("0.000000012345", 18, 18)!, 18, 18)).toBeCloseTo(0.000000012345, 18)
  })

  it.each(["", ".", "0", "0.000", "abc", "-1", "1e5", "1,5"])("%o is not a price", (text) => {
    expect(sqrtPriceFromText(text, 18, 18)).toBeNull()
  })

  it("refuses a price no pool can have", () => {
    expect(sqrtPriceFromText("1" + "0".repeat(60), 18, 18)).toBeNull()
  })

  it("converts between ticks and prices", () => {
    expect(priceAtTick(0, 18, 6)).toBe(1e12)
    expect(tickAtPrice(priceAtTick(-201234, 18, 6), 18, 6)).toBe(-201234)
    expect(tickAtPrice(0, 18, 18)).toBe(MIN_TICK)
    expect(tickAtPrice(Infinity, 18, 18)).toBe(MAX_TICK)
  })
})

describe("liquidity", () => {
  const range = { tickLower: -6000, tickUpper: 6000 }

  it("provides both tokens inside the range", () => {
    const liquidity = liquidityForAmounts(ETHER, ETHER, Q96, range)
    const [amount0, amount1] = amountsForLiquidity(liquidity, Q96, range, true)
    // The range is symmetric around the price, so it takes as much of each.
    expect(ETHER - amount0).toBeLessThan(10n)
    expect(ETHER - amount1).toBeLessThan(10n)
    expect(amount0).toBeLessThanOrEqual(ETHER)
    expect(amount1).toBeLessThanOrEqual(ETHER)
  })

  it("provides one token outside it", () => {
    const below = sqrtPriceAtTick(-6001)
    const above = sqrtPriceAtTick(6001)
    expect(amountsForLiquidity(ETHER, below, range)[1]).toBe(0n)
    expect(amountsForLiquidity(ETHER, above, range)[0]).toBe(0n)
    expect(pairedAmount(ETHER, 0, below, range)).toBe(0n)
    expect(pairedAmount(ETHER, 1, below, range)).toBeNull()
    expect(pairedAmount(ETHER, 1, above, range)).toBe(0n)
    expect(pairedAmount(ETHER, 0, above, range)).toBeNull()
  })

  it("works out the other amount", () => {
    const price = sqrtPriceFromText("4", 18, 18)!
    const [lower, upper] = fullRange(60)
    const full = { tickLower: lower, tickUpper: upper }
    expect(Number(pairedAmount(ETHER, 0, price, full)!) / 1e18).toBeCloseTo(4, 9)
    expect(Number(pairedAmount(ETHER, 1, price, full)!) / 1e18).toBeCloseTo(0.25, 9)
  })

  it("leaves room for the price to move", () => {
    const liquidity = liquidityForAmounts(ETHER, ETHER, Q96, range)
    const [max0, max1] = maxDeposit(liquidity, Q96, range, 50)
    const [min0, min1] = minWithdrawal(liquidity, Q96, range, 50)
    for (const [low, high] of [[min0, max0], [min1, max1]]) {
      expect(low).toBeLessThan(ETHER)
      expect(high).toBeGreaterThan(ETHER)
      expect(Number(high) / 1e18).toBeLessThan(1.02)
      expect(Number(low) / 1e18).toBeGreaterThan(0.98)
    }
    expect(maxDeposit(liquidity, Q96, range, 0)).toEqual(amountsForLiquidity(liquidity, Q96, range, true))
  })

  it("counts fees across the point where the counter wraps around", () => {
    const max = (1n << 256n) - 1n
    expect(feesOwed(1n << 128n, 5n, 2n)).toBe(3n)
    expect(feesOwed(1n << 128n, 4n, max)).toBe(5n)
  })
})

describe("the APR of a range", () => {
  const whole = { tickLower: MIN_TICK, tickUpper: MAX_TICK }
  const narrow = { tickLower: -600, tickUpper: 600 }

  it("is that of the pool when all of it covers every price", () => {
    const liquidity = liquidityForAmounts(ETHER, ETHER, Q96, whole)
    // The pool holds 1 of each token, worth the same, and pays 0.1 of them in a year.
    expect(rangeApr(Q96, whole, 0.1e18, Number(liquidity))).toBeCloseTo(0.05, 6)
  })

  it("grows as much as the liquidity that the same money gives", () => {
    const more = Number(liquidityForAmounts(ETHER, ETHER, Q96, narrow)) / Number(liquidityForAmounts(ETHER, ETHER, Q96, whole))
    expect(rangeApr(Q96, narrow, 1e18, 1e18) / rangeApr(Q96, whole, 1e18, 1e18)).toBeCloseTo(more, 6)
  })

  it("is nothing out of range or without liquidity", () => {
    expect(rangeApr(Q96, { tickLower: 60, tickUpper: 600 }, 1e18, 1e18)).toBe(0)
    expect(rangeApr(Q96, { tickLower: -600, tickUpper: 0 }, 1e18, 1e18)).toBe(0)
    expect(rangeApr(Q96, narrow, 1e18, 0)).toBe(0)
  })
})
