import { isHex, type Hex } from "viem"
import { priceFromSqrt } from "@/lib/uniswap/math"
import { poolId, readPoolKey, readPools, readReserves, type PoolKey, type PoolState } from "@/lib/uniswap/pools"
import { listedPoolKeys } from "@/lib/uniswap/swap"
import { isNative, listedToken, readTokens, TOKENS, type Token } from "@/lib/uniswap/tokens"
import { addUp, DAY, feesOf, inAYear, isOpening, priceLine, sumTraded, tickBefore, toExchange, type Exchange, type History, type PricePoint, type Traded } from "@/lib/uniswap/trades"
import { chainClient, singleClient } from "@/services/chain"
import { TradeService } from "@/services/trades.service"

/** A pool as the pages show it. Amounts are JS numbers in whole tokens: only for reading. */
export interface PoolSummary {
  id: Hex
  key: PoolKey
  tokens: [Token, Token]
  /** token1 for one token0 */
  price: number
  reserves: [number, number]
  /** The reserves in ETH, or null when neither token has a price in it. */
  value: number | null
  /** In ETH. */
  volume: Traded
  /** What the fees of the last week would pay in a year to all the liquidity: 0.05 is 5%. */
  apr: number | null
  /** Those fees, in the smallest units of token1: what the APR of a range comes from. */
  yearlyFees: number | null
}

/** A token with what its pools say about it. Amounts are in ETH. */
export interface TokenSummary {
  token: Token
  /** Null when no pool gives one. */
  price: number | null
  /** Of the price, in the last day. */
  change: number | null
  /** How much of it the pools hold. */
  liquidity: number
  volume: number | null
}

/** What the pools between the tokens of the app say together. */
export interface Market {
  /** Epoch ms. */
  readAt: number
  /** Those of MARKET first, and then the largest. */
  pools: PoolSummary[]
  /** The most traded first. */
  tokens: TokenSummary[]
  volume: Traded
  /** In ETH. */
  fees: Traded
  /** The newest swaps, newest first. */
  latest: Exchange[]
  /** ETH for one of each token, by address. */
  prices: Record<string, number>
}

export interface PoolDetail {
  readAt: number
  pool: PoolSummary
  state: PoolState
  line: PricePoint[]
  /** Other pools with one of its tokens. */
  others: PoolSummary[]
  /** ETH for one of each token, by address. */
  prices: Record<string, number>
}

/** Pools with less than this many ETH are left out of the lists. */
const MIN_VALUE = 0.001
const LATEST = 14
const OTHERS = 3
/** Several pages show the market: those rendered in this time share one reading. */
const SHARED_MS = 30_000

const units = (amount: bigint, { decimals }: Token) => Number(amount) / 10 ** decimals

interface Measured {
  state: PoolState
  tokens: [Token, Token]
  price: number
  reserves: [number, number]
  history: History
}

async function measure(state: PoolState, tokens: [Token, Token], history: History): Promise<Measured> {
  const [amount0, amount1] = await readReserves(singleClient, state.key)
  return {
    state, tokens, history,
    price: priceFromSqrt(state.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals),
    reserves: [units(amount0, tokens[0]), units(amount1, tokens[1])],
  }
}

/** The pool that says the price of each token: the one that holds the most ETH against it. */
function pricePools(pools: readonly Measured[]) {
  const deepest = new Map<string, Measured>()
  for (const pool of pools) {
    const { state, tokens, reserves } = pool
    if (!isNative(state.key.currency0) || state.liquidity === 0n) continue
    if (reserves[0] > (deepest.get(tokens[1].address)?.reserves[0] ?? 0)) deepest.set(tokens[1].address, pool)
  }
  return deepest
}

function summarize({ state, tokens, price, reserves, history }: Measured, prices: ReadonlyMap<string, number>): PoolSummary {
  const [price0, price1] = [prices.get(tokens[0].address), prices.get(tokens[1].address)]
  // One side is enough to know the other: the pool itself says what they are worth to each other.
  const value0 = price0 ?? (price1 === undefined ? null : price1 * price)
  const inEth = (amount: number | null) => (amount === null || value0 === null ? null : amount * value0)
  const traded = addUp(history, ({ amount0 }) => Math.abs(amount0) / 10 ** tokens[0].decimals)
  const yearly = inAYear(traded)
  const fees = yearly === null ? null : (yearly * state.key.fee) / 1_000_000
  const held = reserves[0] + reserves[1] / price
  return {
    id: state.id, key: state.key, tokens, price, reserves,
    value: inEth(held),
    volume: { day: inEth(traded.day), dayBefore: inEth(traded.dayBefore), week: inEth(traded.week) },
    apr: fees === null || held === 0 ? null : fees / held,
    yearlyFees: fees === null ? null : fees * price * 10 ** tokens[1].decimals,
  }
}

const only = (id: Hex, { trades, since, now }: History): History => ({ trades: trades.filter(({ pool }) => pool === id), since, now })
const hasMarket = ({ tokens }: PoolSummary) => tokens.some(({ symbol }) => symbol === "MARKET")

async function readMarket() {
  const [states, history] = await Promise.all([readPools(chainClient, listedPoolKeys()), TradeService.getHistory()])
  const measured = await Promise.all(states.filter(({ liquidity }) => liquidity > 0n).map((state) =>
    measure(state, [listedToken(state.key.currency0)!, listedToken(state.key.currency1)!], only(state.id, history))))

  const deepest = pricePools(measured)
  const prices = new Map(TOKENS.flatMap(({ address }): [string, number][] => {
    if (isNative(address)) return [[address, 1]]
    const pool = deepest.get(address)
    return pool ? [[address, 1 / pool.price]] : []
  }))
  const changeOfPrice = ({ address }: Token) => {
    const pool = deepest.get(address)
    const before = pool && tickBefore(pool.history, pool.state.tick, DAY)
    // The tick is the price of ETH in the token, which goes the other way.
    return pool && before != null ? 1.0001 ** (before - pool.state.tick) - 1 : null
  }

  const pools = measured
    .map((pool) => summarize(pool, prices))
    .filter((pool) => hasMarket(pool) || (pool.value ?? 0) >= MIN_VALUE)
    .sort((a, b) => Number(hasMarket(b)) - Number(hasMarket(a)) || (b.value ?? 0) - (a.value ?? 0))

  const summarizeToken = (token: Token): TokenSummary => {
    const its = pools.filter(({ tokens }) => tokens.includes(token))
    const price = prices.get(token.address) ?? null
    return {
      token, price, change: changeOfPrice(token),
      liquidity: its.reduce((sum, { tokens, reserves }) => sum + reserves[tokens.indexOf(token)], 0) * (price ?? 0),
      volume: sumTraded(its.map(({ volume }) => volume)).day,
    }
  }
  const byId = new Map(measured.map((pool) => [pool.state.id, pool]))
  const market: Market = {
    readAt: Date.now(),
    pools,
    tokens: TOKENS.map(summarizeToken).sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)),
    volume: sumTraded(pools.map(({ volume }) => volume)),
    fees: sumTraded(pools.map(({ volume, key }) => feesOf(volume, key.fee))),
    prices: Object.fromEntries(prices),
    latest: history.trades.filter((trade) => byId.has(trade.pool) && !isOpening(trade)).slice(-LATEST).reverse().map((trade) => toExchange(trade, byId.get(trade.pool)!.tokens)),
  }
  return { market, prices, byId }
}

let shared: { at: number; reading: ReturnType<typeof readMarket> } | undefined

function sharedMarket() {
  if (shared && Date.now() - shared.at < SHARED_MS) return shared.reading
  const mine = { at: Date.now(), reading: readMarket() }
  shared = mine
  mine.reading.catch(() => { if (shared === mine) shared = undefined })
  return mine.reading
}

export const PoolService = {
  async getMarket(): Promise<Market> {
    return (await sharedMarket()).market
  },

  /** Null when there is no such pool, or it has a hook. */
  async getPool(id: string): Promise<PoolDetail | null> {
    if (!isHex(id) || id.length !== 66) return null
    const { market, prices, byId } = await sharedMarket()
    const detail = (measured: Measured, readAt: number): PoolDetail => ({
      readAt,
      pool: summarize(measured, prices),
      state: measured.state,
      line: priceLine(measured.history, measured.state.tick),
      others: market.pools.filter((other) => other.id !== id && other.tokens.some(({ address }) => measured.tokens.some((token) => token.address === address))).slice(0, OTHERS),
      prices: market.prices,
    })
    const listed = byId.get(id)
    if (listed) return detail(listed, market.readAt)

    const key = listedPoolKeys().find((candidate) => poolId(candidate) === id) ?? await readPoolKey(chainClient, id)
    if (!key || !isNative(key.hooks)) return null
    const [[state], tokens, history] = await Promise.all([readPools(chainClient, [key]), readTokens(chainClient, [key.currency0, key.currency1]), TradeService.getPoolHistory(id)])
    if (!state || tokens.length !== 2) return null
    return detail(await measure(state, [tokens[0], tokens[1]], history), Date.now())
  },
}
