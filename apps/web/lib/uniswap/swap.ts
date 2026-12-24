// lib/uniswap/swap.ts
//
// Finding the best way from one token to another through v4 pools, and turning it into a call to
// the Universal Router.

import { encodeAbiParameters, type Address, type Hex } from "viem"
import { quoterAbi, UNISWAP } from "./contracts"
import { permitAbi, type SignedPermit } from "./permit2"
import { packActions, pairsOf, poolKeysOf, type PoolState } from "./pools"
import { isNative, NATIVE, sameAddress, TOKENS, type Token } from "./tokens"
import type { ChainReader } from "@/lib/tx"

export interface Route {
  /** One pool per hop. */
  pools: PoolState[]
  /** From the token paid to the token received. */
  tokens: Address[]
}

export interface Quote {
  route: Route
  amountIn: bigint
  amountOut: bigint
  /** How much worse than the current price, once the fees are set aside: 0.01 is 1%. */
  priceImpact: number
  /** What the liquidity providers keep: 0.003 is 0.3%. */
  feeRate: number
}

/** Tokens a swap may go through. */
const HUBS = TOKENS.filter((token) => isNative(token.address) || token.symbol === "USDC" || token.symbol === "MARKET")
/** Of the pools of a pair, those worth trying in a route of two hops. */
const POOLS_PER_HOP = 2

/** The keys of the pools that could take part in a swap. */
export function swapPoolKeys(tokenIn: Token, tokenOut: Token) {
  const hubs = HUBS.filter((hub) => !sameAddress(hub.address, tokenIn.address) && !sameAddress(hub.address, tokenOut.address))
  return poolKeysOf([[tokenIn, tokenOut], ...hubs.flatMap((hub): [Token, Token][] => [[tokenIn, hub], [hub, tokenOut]])])
}

/** Every pool between the tokens the app knows. */
export const listedPoolKeys = () => poolKeysOf(pairsOf(TOKENS))

/** The pools of a pair that have liquidity, deepest first. */
function poolsBetween(pools: readonly PoolState[], a: Address, b: Address): PoolState[] {
  return pools
    .filter(({ key, liquidity }) => liquidity > 0n && (
      (sameAddress(key.currency0, a) && sameAddress(key.currency1, b)) || (sameAddress(key.currency0, b) && sameAddress(key.currency1, a))
    ))
    .sort((x, y) => (y.liquidity > x.liquidity ? 1 : -1))
}

export function findRoutes(pools: readonly PoolState[], tokenIn: Address, tokenOut: Address): Route[] {
  const direct = poolsBetween(pools, tokenIn, tokenOut).map((pool): Route => ({ pools: [pool], tokens: [tokenIn, tokenOut] }))
  const throughHubs = HUBS.map((hub) => hub.address)
    .filter((hub) => !sameAddress(hub, tokenIn) && !sameAddress(hub, tokenOut))
    .flatMap((hub) => {
      const first = poolsBetween(pools, tokenIn, hub).slice(0, POOLS_PER_HOP)
      const second = poolsBetween(pools, hub, tokenOut).slice(0, POOLS_PER_HOP)
      return first.flatMap((a) => second.map((b): Route => ({ pools: [a, b], tokens: [tokenIn, hub, tokenOut] })))
    })
  return [...direct, ...throughHubs]
}

/** The path as the contracts want it: each step names the token it leads to. */
const pathOf = ({ pools, tokens }: Route) =>
  pools.map(({ key }, i) => ({ intermediateCurrency: tokens[i + 1], fee: key.fee, tickSpacing: key.tickSpacing, hooks: key.hooks, hookData: "0x" as Hex }))

/** What the route would pay at the current prices, without moving them. */
function amountAtSpot({ pools, tokens }: Route, amountIn: bigint): { amount: number; feeRate: number } {
  let amount = Number(amountIn)
  let kept = 1
  pools.forEach(({ key, sqrtPriceX96 }, i) => {
    const price = (Number(sqrtPriceX96) / 2 ** 96) ** 2
    const share = 1 - key.fee / 1_000_000
    amount *= (sameAddress(tokens[i], key.currency0) ? price : 1 / price) * share
    kept *= share
  })
  return { amount, feeRate: 1 - kept }
}

/** Asks the chain what each route would pay and keeps the best. Null when no pool can take the amount. */
export async function bestQuote(client: ChainReader, routes: readonly Route[], amountIn: bigint): Promise<Quote | null> {
  const results = await Promise.allSettled(routes.map((route) =>
    client.readContract({
      address: UNISWAP.quoter, abi: quoterAbi, functionName: "quoteExactInput",
      args: [{ exactCurrency: route.tokens[0], path: pathOf(route), exactAmount: amountIn }],
    }),
  ))
  let best: Quote | null = null
  results.forEach((result, i) => {
    if (result.status === "rejected") return
    const [amountOut] = result.value
    if (amountOut === 0n || (best && best.amountOut >= amountOut)) return
    const spot = amountAtSpot(routes[i], amountIn)
    best = { route: routes[i], amountIn, amountOut, feeRate: spot.feeRate, priceImpact: Math.max(0, 1 - Number(amountOut) / spot.amount) }
  })
  return best
}

export const withSlippage = (amount: bigint, slippageBps: number) => (amount * BigInt(10_000 - slippageBps)) / 10_000n

// Universal Router commands and v4 actions.
const PERMIT2_PERMIT_BATCH = 0x03
const SWEEP = 0x04
const V4_SWAP = 0x10
const SWAP_EXACT_IN = 0x07
const SETTLE_ALL = 0x0c
const TAKE_ALL = 0x0f
/** The router reads this address as "whoever sent the transaction". */
const SENDER = "0x0000000000000000000000000000000000000001"

const exactInputAbi = [{
  type: "tuple",
  components: [
    { type: "address", name: "currencyIn" },
    {
      type: "tuple[]", name: "path", components: [
        { type: "address", name: "intermediateCurrency" }, { type: "uint24", name: "fee" }, { type: "int24", name: "tickSpacing" },
        { type: "address", name: "hooks" }, { type: "bytes", name: "hookData" },
      ],
    },
    { type: "uint256[]", name: "minHopPriceX36" },
    { type: "uint128", name: "amountIn" },
    { type: "uint128", name: "amountOutMinimum" },
  ],
}] as const
const amountAbi = [{ type: "address" }, { type: "uint256" }] as const

/** The arguments of UniversalRouter.execute, except the deadline, and the ETH to send with it. */
export function encodeSwap({ route, amountIn }: Pick<Quote, "route" | "amountIn">, minimumOut: bigint, permit?: SignedPermit) {
  const tokenIn = route.tokens[0]
  const tokenOut = route.tokens[route.tokens.length - 1]
  const swap = encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], [
    packActions([SWAP_EXACT_IN, SETTLE_ALL, TAKE_ALL]),
    [
      encodeAbiParameters(exactInputAbi, [{ currencyIn: tokenIn, path: pathOf(route), minHopPriceX36: [], amountIn, amountOutMinimum: minimumOut }]),
      encodeAbiParameters(amountAbi, [tokenIn, amountIn]),
      encodeAbiParameters(amountAbi, [tokenOut, minimumOut]),
    ],
  ])

  const commands: number[] = []
  const inputs: Hex[] = []
  if (permit) {
    commands.push(PERMIT2_PERMIT_BATCH)
    inputs.push(encodeAbiParameters([permitAbi, { type: "bytes" }], [permit.permit, permit.signature]))
  }
  commands.push(V4_SWAP)
  inputs.push(swap)
  if (isNative(tokenIn)) {
    // A pool that runs dry takes only part of the ETH. The rest must come back.
    commands.push(SWEEP)
    inputs.push(encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint256" }], [NATIVE.address, SENDER, 0n]))
  }
  return { commands: packActions(commands), inputs, value: isNative(tokenIn) ? amountIn : 0n }
}
