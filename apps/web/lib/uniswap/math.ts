// lib/uniswap/math.ts
//
// The arithmetic of concentrated liquidity, in bigint and with the rounding of the contracts
// (TickMath, LiquidityAmounts and SqrtPriceMath of Uniswap v4). A price is always the amount of
// token1 for one token0. Prices as JS numbers are only for showing them.

export const MIN_TICK = -887272
export const MAX_TICK = 887272
export const MIN_SQRT_PRICE = 4295128739n
export const MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970342n

const Q96 = 1n << 96n
const Q128 = 1n << 128n
const MAX_UINT256 = (1n << 256n) - 1n

/** 1.0001^(-2^i / 2) in Q128, for each bit of the tick. */
const TICK_FACTORS = [
  0xfffcb933bd6fad37aa2d162d1a594001n, 0xfff97272373d413259a46990580e213an, 0xfff2e50f5f656932ef12357cf3c7fdccn,
  0xffe5caca7e10e4e61c3624eaa0941cd0n, 0xffcb9843d60f6159c9db58835c926644n, 0xff973b41fa98c081472e6896dfb254c0n,
  0xff2ea16466c96a3843ec78b326b52861n, 0xfe5dee046a99a2a811c461f1969c3053n, 0xfcbe86c7900a88aedcffc83b479aa3a4n,
  0xf987a7253ac413176f2b074cf7815e54n, 0xf3392b0822b70005940c7a398e4b70f3n, 0xe7159475a2c29b7443b29c7fa6e889d9n,
  0xd097f3bdfd2022b8845ad8f792aa5825n, 0xa9f746462d870fdf8a65dc1f90e061e5n, 0x70d869a156d2a1b890bb3df62baf32f7n,
  0x31be135f97d08fd981231505542fcfa6n, 0x9aa508b5b7a84e1c677de54f3e99bc9n, 0x5d6af8dedb81196699c329225ee604n,
  0x2216e584f5fa1ea926041bedfe98n, 0x48a170391f7dc42444e8fa2n,
]

export function sqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) throw new RangeError(`Tick out of range: ${tick}`)
  const steps = Math.abs(tick)
  let ratio = Q128
  for (let bit = 0; bit < TICK_FACTORS.length; bit++) {
    if (steps & (1 << bit)) ratio = (ratio * TICK_FACTORS[bit]) >> 128n
  }
  if (tick > 0) ratio = MAX_UINT256 / ratio
  // From Q128 to Q96, rounded up.
  return (ratio + (1n << 32n) - 1n) >> 32n
}

/** The highest tick whose price is not above `sqrtPriceX96`. */
export function tickAtSqrtPrice(sqrtPriceX96: bigint): number {
  if (sqrtPriceX96 < MIN_SQRT_PRICE || sqrtPriceX96 >= MAX_SQRT_PRICE) throw new RangeError("Price out of range")
  // The logarithm is off by far less than a tick, and the exact prices around it settle the rest.
  let tick = Math.round((2 * Math.log(Number(sqrtPriceX96) / 2 ** 96)) / Math.log(1.0001))
  tick = Math.min(MAX_TICK - 1, Math.max(MIN_TICK, tick))
  while (sqrtPriceAtTick(tick) > sqrtPriceX96) tick--
  while (sqrtPriceAtTick(tick + 1) <= sqrtPriceX96) tick++
  return tick
}

/** The widest range a pool admits. */
export function fullRange(tickSpacing: number): [lower: number, upper: number] {
  const limit = Math.floor(MAX_TICK / tickSpacing) * tickSpacing
  return [-limit, limit]
}

/** The closest tick a position can use. */
export function usableTick(tick: number, tickSpacing: number): number {
  const [lower, upper] = fullRange(tickSpacing)
  return Math.min(upper, Math.max(lower, Math.round(tick / tickSpacing) * tickSpacing))
}

function sqrt(value: bigint): bigint {
  if (value < 2n) return value
  let x = 1n << BigInt(Math.ceil(value.toString(2).length / 2))
  for (;;) {
    const next = (x + value / x) >> 1n
    if (next >= x) return x
    x = next
  }
}

const DECIMAL = /^(\d*)\.?(\d*)$/

/** The price of a pool from what a person types ("0.0025"), or null if it is not a price. */
export function sqrtPriceFromText(text: string, decimals0: number, decimals1: number): bigint | null {
  const match = DECIMAL.exec(text.trim())
  if (!match) return null
  const [, whole, fraction] = match
  const digits = BigInt(whole + fraction || "0")
  if (digits === 0n) return null
  const numerator = digits * 10n ** BigInt(decimals1)
  const denominator = 10n ** BigInt(fraction.length + decimals0)
  const price = sqrt((numerator << 192n) / denominator)
  return price > MIN_SQRT_PRICE && price < MAX_SQRT_PRICE ? price : null
}

export function priceFromSqrt(sqrtPriceX96: bigint, decimals0: number, decimals1: number): number {
  return (Number(sqrtPriceX96) / 2 ** 96) ** 2 * 10 ** (decimals0 - decimals1)
}

export function priceAtTick(tick: number, decimals0: number, decimals1: number): number {
  return 1.0001 ** tick * 10 ** (decimals0 - decimals1)
}

export function tickAtPrice(price: number, decimals0: number, decimals1: number): number {
  if (!(price > 0)) return MIN_TICK
  const tick = Math.log(price * 10 ** (decimals1 - decimals0)) / Math.log(1.0001)
  return Math.min(MAX_TICK, Math.max(MIN_TICK, Math.round(tick)))
}

const divUp = (a: bigint, b: bigint) => (a + b - 1n) / b
const min = (a: bigint, b: bigint) => (a < b ? a : b)
const max = (a: bigint, b: bigint) => (a > b ? a : b)

export interface Range {
  tickLower: number
  tickUpper: number
}

/** What `liquidity` in a range is worth at a price. Deposits round up and withdrawals down, as the pool does. */
export function amountsForLiquidity(liquidity: bigint, sqrtPriceX96: bigint, range: Range, roundUp = false): [amount0: bigint, amount1: bigint] {
  const lower = sqrtPriceAtTick(range.tickLower)
  const upper = sqrtPriceAtTick(range.tickUpper)
  const price = min(upper, max(lower, sqrtPriceX96))
  const divide = roundUp ? divUp : (a: bigint, b: bigint) => a / b
  return [divide(divide((liquidity << 96n) * (upper - price), upper), price), divide(liquidity * (price - lower), Q96)]
}

/** The liquidity that `amount` of one of the tokens can provide, or null if the range does not take that token. */
function liquidityForAmount(amount: bigint, token: 0 | 1, sqrtPriceX96: bigint, range: Range): bigint | null {
  const lower = sqrtPriceAtTick(range.tickLower)
  const upper = sqrtPriceAtTick(range.tickUpper)
  const price = min(upper, max(lower, sqrtPriceX96))
  if (token === 0) return price === upper ? null : (amount * ((price * upper) / Q96)) / (upper - price)
  return price === lower ? null : (amount * Q96) / (price - lower)
}

/** The most liquidity both amounts can provide together. */
export function liquidityForAmounts(amount0: bigint, amount1: bigint, sqrtPriceX96: bigint, range: Range): bigint {
  const from0 = liquidityForAmount(amount0, 0, sqrtPriceX96, range)
  const from1 = liquidityForAmount(amount1, 1, sqrtPriceX96, range)
  if (from0 === null) return from1 ?? 0n
  return from1 === null ? from0 : min(from0, from1)
}

/** The amount of the other token that goes with `amount`: 0 when the range only takes this one, null when it does not take it. */
export function pairedAmount(amount: bigint, token: 0 | 1, sqrtPriceX96: bigint, range: Range): bigint | null {
  const liquidity = liquidityForAmount(amount, token, sqrtPriceX96, range)
  return liquidity === null ? null : amountsForLiquidity(liquidity, sqrtPriceX96, range, true)[1 - token]
}

/** The prices `bps` hundredths of a percent below and above. */
function pricesAround(sqrtPriceX96: bigint, bps: number): [low: bigint, high: bigint] {
  const scale = 10 ** 12
  const at = (factor: number) => (sqrtPriceX96 * BigInt(Math.round(Math.sqrt(factor) * scale))) / BigInt(scale)
  return [max(MIN_SQRT_PRICE, at(1 - bps / 10_000)), min(MAX_SQRT_PRICE, at(1 + bps / 10_000))]
}

/** The most a deposit can cost if the price moves up to `slippageBps` before it is mined. */
export function maxDeposit(liquidity: bigint, sqrtPriceX96: bigint, range: Range, slippageBps: number): [bigint, bigint] {
  const [low, high] = pricesAround(sqrtPriceX96, slippageBps)
  return [amountsForLiquidity(liquidity, low, range, true)[0], amountsForLiquidity(liquidity, high, range, true)[1]]
}

/** The least a withdrawal can give under the same condition. */
export function minWithdrawal(liquidity: bigint, sqrtPriceX96: bigint, range: Range, slippageBps: number): [bigint, bigint] {
  const [low, high] = pricesAround(sqrtPriceX96, slippageBps)
  return [amountsForLiquidity(liquidity, high, range)[0], amountsForLiquidity(liquidity, low, range)[1]]
}

/**
 * What a deposit in a range would earn in a year, as a part of it: 0.05 is 5%. `yearlyFees` are those
 * the pool pays in a year, all counted in the smallest units of token1, and `inRange` the liquidity
 * they are shared with. Only for reading.
 */
export function rangeApr(sqrtPriceX96: bigint, range: Range, yearlyFees: number, inRange: number): number {
  const price = Number(sqrtPriceX96) / 2 ** 96
  const lower = 1.0001 ** (range.tickLower / 2)
  const upper = 1.0001 ** (range.tickUpper / 2)
  if (price < lower || price >= upper || inRange <= 0) return 0
  // What one unit of liquidity costs, with its token0 valued at the current price.
  const cost = price * price * (1 / price - 1 / upper) + (price - lower)
  return yearlyFees / (inRange * cost)
}

/** Fees of a position since they were last collected. The counters of the pool wrap around on purpose. */
export function feesOwed(liquidity: bigint, growthNow: bigint, growthBefore: bigint): bigint {
  return (((growthNow - growthBefore) & MAX_UINT256) * liquidity) / Q128
}
