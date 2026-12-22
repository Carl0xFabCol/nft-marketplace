import { createPublicClient, fallback, isHex, type Hex, type PublicClient } from "viem"
import { poolManagerAbi, UNISWAP } from "@/lib/uniswap/contracts"
import { priceFromSqrt } from "@/lib/uniswap/math"
import { poolId, readPoolKey, readPools, readReserves, type PoolKey, type PoolState } from "@/lib/uniswap/pools"
import { listedPoolKeys } from "@/lib/uniswap/swap"
import { isNative, listedToken, readTokens, type Token } from "@/lib/uniswap/tokens"
import { chain, chainClient, nodes } from "@/services/chain"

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
  /** Traded in the last day, in ETH. Null when unknown. */
  volume: number | null
}

/** Sepolia makes a block every 12 seconds. */
const BLOCKS_PER_DAY = 7200n
/** Pools with less than this many ETH are left out of the list. */
const MIN_VALUE = 0.001

// Adding up the reserves of a pool goes over all its ticks: too much work to share a call.
const single: PublicClient = createPublicClient({ chain, transport: fallback(nodes) })
// The default node refuses to search a whole day of events, and the backup one does it.
const history: PublicClient = createPublicClient({ chain, transport: fallback(nodes.toReversed()) })

const units = (amount: bigint, { decimals }: Token) => Number(amount) / 10 ** decimals

type Measured = { state: PoolState; tokens: [Token, Token]; price: number; reserves: [number, number] }

async function measure(state: PoolState, tokens: [Token, Token]): Promise<Measured> {
  const [amount0, amount1] = await readReserves(single, state.key)
  return {
    state, tokens,
    price: priceFromSqrt(state.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals),
    reserves: [units(amount0, tokens[0]), units(amount1, tokens[1])],
  }
}

/** What each token is worth in ETH, by the pool that holds the most ETH against it. */
function pricesInEth(pools: readonly Measured[]) {
  const prices = new Map<string, number>()
  const depth = new Map<string, number>()
  for (const { state, tokens, price, reserves } of pools) {
    if (!isNative(state.key.currency0) || state.liquidity === 0n) continue
    prices.set(state.key.currency0, 1)
    if (reserves[0] <= (depth.get(tokens[1].address) ?? 0)) continue
    depth.set(tokens[1].address, reserves[0])
    prices.set(tokens[1].address, 1 / price)
  }
  return (token: Token) => prices.get(token.address)
}

/** Units of token0 and token1 traded in each pool over the last day, or null if no node would say. */
async function readVolumes(ids: Hex[]): Promise<Map<Hex, [bigint, bigint]> | null> {
  try {
    const head = await history.getBlockNumber()
    const logs = await history.getLogs({
      address: UNISWAP.poolManager, event: poolManagerAbi[0], args: { id: ids }, fromBlock: head - BLOCKS_PER_DAY, toBlock: head,
    })
    const volumes = new Map<Hex, [bigint, bigint]>(ids.map((id) => [id, [0n, 0n]]))
    const size = (amount = 0n) => (amount < 0n ? -amount : amount)
    for (const { args: { id, amount0, amount1 } } of logs) {
      const volume = id && volumes.get(id)
      if (volume) volumes.set(id, [volume[0] + size(amount0), volume[1] + size(amount1)])
    }
    return volumes
  } catch (error) {
    console.error("Pool volumes unavailable:", error instanceof Error ? error.name : error)
    return null
  }
}

function summarize({ state, tokens, price, reserves }: Measured, priceOf: (token: Token) => number | undefined, traded: [bigint, bigint] | undefined): PoolSummary {
  const [price0, price1] = [priceOf(tokens[0]), priceOf(tokens[1])]
  // One side is enough to know the other: the pool itself says what they are worth to each other.
  const value0 = price0 ?? (price1 === undefined ? undefined : price1 * price)
  return {
    id: state.id, key: state.key, tokens, price, reserves,
    value: value0 === undefined ? null : reserves[0] * value0 + (reserves[1] * value0) / price,
    volume: value0 === undefined || !traded ? null : units(traded[0], tokens[0]) * value0,
  }
}

export const PoolService = {
  /** The pools between the tokens of the app: those of MARKET first, and then the largest. */
  async getPools(): Promise<PoolSummary[]> {
    const states = (await readPools(chainClient, listedPoolKeys())).filter(({ liquidity }) => liquidity > 0n)
    const [pools, volumes] = await Promise.all([
      Promise.all(states.map((state) => measure(state, [listedToken(state.key.currency0)!, listedToken(state.key.currency1)!]))),
      readVolumes(states.map(({ id }) => id)),
    ])
    const priceOf = pricesInEth(pools)
    const hasMarket = ({ tokens }: PoolSummary) => tokens.some(({ symbol }) => symbol === "MARKET")
    return pools
      .map((pool) => summarize(pool, priceOf, volumes?.get(pool.state.id)))
      .filter((pool) => hasMarket(pool) || (pool.value ?? 0) >= MIN_VALUE)
      .sort((a, b) => Number(hasMarket(b)) - Number(hasMarket(a)) || (b.value ?? 0) - (a.value ?? 0))
  },

  /** Null when there is no such pool, or it has a hook. */
  async getPool(id: string): Promise<PoolSummary | null> {
    if (!isHex(id) || id.length !== 66) return null
    const key = listedPoolKeys().find((candidate) => poolId(candidate) === id) ?? await readPoolKey(chainClient, id)
    if (!key || !isNative(key.hooks)) return null
    const [[state], tokens, volumes] = await Promise.all([readPools(chainClient, [key]), readTokens(chainClient, [key.currency0, key.currency1]), readVolumes([id])])
    if (!state || tokens.length !== 2) return null
    const pool = await measure(state, [tokens[0], tokens[1]])
    return summarize(pool, pricesInEth([pool]), volumes?.get(id))
  },
}
