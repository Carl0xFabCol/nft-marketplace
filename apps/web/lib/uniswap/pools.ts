// lib/uniswap/pools.ts
//
// A v4 pool has no address: it is an entry of the PoolManager, under the hash of its key. The app
// reads and creates pools without hooks, in the four usual fees. A hook is code of a third party
// that runs inside every swap, so pools with one are left out.

import { concat, encodeAbiParameters, keccak256, pad, zeroAddress, type Address, type Hex } from "viem"
import { reservesLensAbi, positionManagerAbi, stateViewAbi, UNISWAP } from "./contracts"
import { sameAddress, sortTokens, type Token } from "./tokens"
import type { ChainReader } from "@/lib/tx"

export interface PoolKey {
  currency0: Address
  currency1: Address
  /** Hundredths of a basis point: 3000 is 0.3%. */
  fee: number
  tickSpacing: number
  hooks: Address
}

export interface PoolState {
  id: Hex
  key: PoolKey
  sqrtPriceX96: bigint
  tick: number
  /** In range at the current price. */
  liquidity: bigint
}

export const FEE_TIERS = [
  { fee: 100, tickSpacing: 1, use: "Best for pairs that keep the same price" },
  { fee: 500, tickSpacing: 10, use: "Best for stable pairs" },
  { fee: 3000, tickSpacing: 60, use: "Best for most pairs" },
  { fee: 10000, tickSpacing: 200, use: "Best for new or volatile tokens" },
] as const

/** "0.3%" */
export const feeLabel = (fee: number) => `${fee / 10_000}%`

export const poolKeyAbi = [
  { type: "address", name: "currency0" },
  { type: "address", name: "currency1" },
  { type: "uint24", name: "fee" },
  { type: "int24", name: "tickSpacing" },
  { type: "address", name: "hooks" },
] as const

export function poolId(key: PoolKey): Hex {
  return keccak256(encodeAbiParameters(poolKeyAbi, [key.currency0, key.currency1, key.fee, key.tickSpacing, key.hooks]))
}

/** The key of the pool of two tokens, given in any order. */
export function poolKey(a: Pick<Token, "address">, b: Pick<Token, "address">, tier: { fee: number; tickSpacing: number }): PoolKey {
  const [token0, token1] = sortTokens(a, b)
  return { currency0: token0.address, currency1: token1.address, fee: tier.fee, tickSpacing: tier.tickSpacing, hooks: zeroAddress }
}

/** Every pool there can be between these pairs. */
export function poolKeysOf(pairs: readonly (readonly [Token, Token])[]): PoolKey[] {
  return pairs.flatMap(([a, b]) => (sameAddress(a.address, b.address) ? [] : FEE_TIERS.map((tier) => poolKey(a, b, tier))))
}

export function pairsOf(tokens: readonly Token[]): [Token, Token][] {
  return tokens.flatMap((a, i) => tokens.slice(i + 1).map((b): [Token, Token] => [a, b]))
}

/** Reads pools by key. Those nobody has created yet are missing from the result. */
export async function readPools(client: ChainReader, keys: readonly PoolKey[]): Promise<PoolState[]> {
  const states = await Promise.all(keys.map(async (key): Promise<PoolState> => {
    const id = poolId(key)
    const [[sqrtPriceX96, tick], liquidity] = await Promise.all([
      client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getSlot0", args: [id] }),
      client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getLiquidity", args: [id] }),
    ])
    return { id, key, sqrtPriceX96, tick, liquidity }
  }))
  return states.filter((state) => state.sqrtPriceX96 > 0n)
}

/** All the tokens a pool holds, at any price, without the fees nobody has collected. */
export async function readReserves(client: ChainReader, key: PoolKey): Promise<[bigint, bigint]> {
  const { coreAmount0, coreAmount1 } = await client.readContract({
    address: UNISWAP.reservesLens, abi: reservesLensAbi, functionName: "getPoolTVL", args: [UNISWAP.poolManager, key],
  })
  return [coreAmount0, coreAmount1]
}

/** The key behind an id, or null if no position was ever opened in that pool. */
export async function readPoolKey(client: ChainReader, id: Hex): Promise<PoolKey | null> {
  const [currency0, currency1, fee, tickSpacing, hooks] = await client.readContract({
    address: UNISWAP.positionManager, abi: positionManagerAbi, functionName: "poolKeys", args: [id.slice(0, 52) as Hex],
  })
  return tickSpacing === 0 ? null : { currency0, currency1, fee, tickSpacing, hooks }
}

export interface LiquidityStep {
  /** The price range of this step, as ticks. */
  from: number
  to: number
  liquidity: bigint
}

/**
 * How liquidity is spread around the current price, as steps of constant liquidity.
 * `words` is how many groups of 256 usable ticks to read on each side.
 */
export async function readLiquiditySteps(client: ChainReader, pool: PoolState, words: number): Promise<LiquidityStep[]> {
  const { tickSpacing } = pool.key
  const center = Math.floor(Math.floor(pool.tick / tickSpacing) / 256)
  const last = Math.floor(887272 / tickSpacing / 256)
  const wanted = Array.from({ length: 2 * words + 1 }, (_, i) => center - words + i).filter((word) => word >= -last - 1 && word <= last)
  const groups = await Promise.all(wanted.map((word) =>
    client.readContract({ address: UNISWAP.reservesLens, abi: reservesLensAbi, functionName: "getPopulatedTicksInWord", args: [UNISWAP.poolManager, pool.key, word] }),
  ))
  const ticks = groups.flat().sort((a, b) => a.tick - b.tick)
  const from = wanted[0] * 256 * tickSpacing
  const to = (wanted[wanted.length - 1] + 1) * 256 * tickSpacing

  // Liquidity is known at the current price; each tick says how much it changes there.
  const steps: LiquidityStep[] = []
  let liquidity = pool.liquidity
  let edge = to
  const above = ticks.filter((tick) => tick.tick > pool.tick)
  const below = ticks.filter((tick) => tick.tick <= pool.tick).reverse()
  let start = below[0]?.tick ?? from
  for (const { tick, liquidityNet } of above) {
    steps.push({ from: start, to: tick, liquidity })
    liquidity += liquidityNet
    start = tick
  }
  steps.push({ from: start, to: edge, liquidity })
  liquidity = pool.liquidity
  edge = below[0]?.tick ?? from
  for (const [i, { liquidityNet }] of below.entries()) {
    liquidity -= liquidityNet
    const next = below[i + 1]?.tick ?? from
    steps.unshift({ from: next, to: edge, liquidity })
    edge = next
  }
  return steps.filter((step) => step.to > step.from)
}

/** Where the PoolManager keeps a position of the PositionManager. */
export const positionSalt = (tokenId: bigint): Hex => pad(`0x${tokenId.toString(16)}`, { size: 32 })

export const packActions = (actions: readonly number[]): Hex => concat(actions.map((action) => pad(`0x${action.toString(16)}`, { size: 1 })))
