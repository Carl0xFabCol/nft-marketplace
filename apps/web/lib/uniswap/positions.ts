// lib/uniswap/positions.ts
//
// Liquidity positions: NFTs of the PositionManager. It takes a list of actions and settles what
// they add up to at the end.

import { encodeAbiParameters, encodeFunctionData, type Address, type Hex } from "viem"
import { positionManagerAbi, stateViewAbi, UNISWAP } from "./contracts"
import { amountsForLiquidity, feesOwed, maxDeposit, minWithdrawal, type Range } from "./math"
import { packActions, poolKeyAbi, positionSalt, readPools, type PoolKey, type PoolState } from "./pools"
import type { SignedPermit } from "./permit2"
import { isNative, sameAddress } from "./tokens"
import type { ChainReader } from "@/lib/tx"

export interface Position extends Range {
  id: bigint
  pool: PoolState
  liquidity: bigint
  /** What the liquidity is worth now, without the fees. */
  amounts: [bigint, bigint]
  fees: [bigint, bigint]
}

const INCREASE_LIQUIDITY = 0x00
const DECREASE_LIQUIDITY = 0x01
const MINT_POSITION = 0x02
const BURN_POSITION = 0x03
const SETTLE_PAIR = 0x0d
const TAKE_PAIR = 0x11
const CLOSE_CURRENCY = 0x12
const SWEEP = 0x14
/** The contract reads this address as "whoever sent the transaction". */
const SENDER = "0x0000000000000000000000000000000000000001"

const address = { type: "address" } as const
const uint128 = { type: "uint128" } as const
const uint256 = { type: "uint256" } as const
const int24 = { type: "int24" } as const
const bytes = { type: "bytes" } as const

type Action = [action: number, params: Hex]

const pair = (key: PoolKey) => encodeAbiParameters([address, address], [key.currency0, key.currency1])
const takePair = (key: PoolKey): Action => [TAKE_PAIR, encodeAbiParameters([address, address, address], [key.currency0, key.currency1, SENDER])]
/** ETH is sent with a margin for price changes: what is not used comes back. */
const returnEth = (key: PoolKey): Action[] => (isNative(key.currency0) ? [[SWEEP, encodeAbiParameters([address, address], [key.currency0, SENDER])]] : [])

function modifyLiquidities(actions: readonly Action[], deadline: bigint): Hex {
  const unlockData = encodeAbiParameters([bytes, { type: "bytes[]" }], [packActions(actions.map(([action]) => action)), actions.map(([, params]) => params)])
  return encodeFunctionData({ abi: positionManagerAbi, functionName: "modifyLiquidities", args: [unlockData, deadline] })
}

/** Calls for PositionManager.multicall, and the ETH to send with them. */
export interface PositionCall {
  data: Hex[]
  value: bigint
}

export interface DepositTerms {
  liquidity: bigint
  sqrtPriceX96: bigint
  slippageBps: number
  deadline: bigint
  permit?: SignedPermit
  owner: Address
  /** The most ETH that can be sent, so that the margin does not ask for more than there is. */
  ethAvailable?: bigint
}

const permitCall = (owner: Address, permit?: SignedPermit): Hex[] =>
  permit ? [encodeFunctionData({ abi: positionManagerAbi, functionName: "permitBatch", args: [owner, permit.permit, permit.signature] })] : []

function ethFor(key: PoolKey, max0: bigint, available = max0): bigint {
  if (!isNative(key.currency0)) return 0n
  return max0 < available ? max0 : available
}

/** Opens a position. With `create`, it also creates the pool at the price of the terms. */
export function encodeMint(key: PoolKey, range: Range, terms: DepositTerms, create: boolean): PositionCall {
  const [max0, max1] = maxDeposit(terms.liquidity, terms.sqrtPriceX96, range, terms.slippageBps)
  const mint = encodeAbiParameters(
    [{ type: "tuple", components: poolKeyAbi }, int24, int24, uint256, uint128, uint128, address, bytes],
    [key, range.tickLower, range.tickUpper, terms.liquidity, max0, max1, SENDER, "0x"],
  )
  return {
    data: [
      ...(create ? [encodeFunctionData({ abi: positionManagerAbi, functionName: "initializePool", args: [key, terms.sqrtPriceX96] })] : []),
      ...permitCall(terms.owner, terms.permit),
      modifyLiquidities([[MINT_POSITION, mint], [SETTLE_PAIR, pair(key)], ...returnEth(key)], terms.deadline),
    ],
    value: ethFor(key, max0, terms.ethAvailable),
  }
}

/** Adds liquidity to a position. Its uncollected fees go towards the deposit. */
export function encodeIncrease(position: Pick<Position, "id" | "pool" | keyof Range>, terms: DepositTerms): PositionCall {
  const { key } = position.pool
  const [max0, max1] = maxDeposit(terms.liquidity, terms.sqrtPriceX96, position, terms.slippageBps)
  const increase = encodeAbiParameters([uint256, uint256, uint128, uint128, bytes], [position.id, terms.liquidity, max0, max1, "0x"])
  return {
    data: [
      ...permitCall(terms.owner, terms.permit),
      modifyLiquidities([
        [INCREASE_LIQUIDITY, increase],
        // The fees can cover more than what is owed of a token, so each one is settled in its own direction.
        [CLOSE_CURRENCY, encodeAbiParameters([address], [key.currency0])],
        [CLOSE_CURRENCY, encodeAbiParameters([address], [key.currency1])],
        ...returnEth(key),
      ], terms.deadline),
    ],
    value: ethFor(key, max0, terms.ethAvailable),
  }
}

/** Takes out part of a position, or all of it, and its fees. A position left empty is burned. */
export function encodeDecrease(position: Position, percent: number, slippageBps: number, deadline: bigint): PositionCall {
  const { key, sqrtPriceX96 } = position.pool
  const liquidity = (position.liquidity * BigInt(percent)) / 100n
  const [min0, min1] = minWithdrawal(liquidity, sqrtPriceX96, position, slippageBps)
  const action: Action = percent === 100
    ? [BURN_POSITION, encodeAbiParameters([uint256, uint128, uint128, bytes], [position.id, min0, min1, "0x"])]
    : [DECREASE_LIQUIDITY, encodeAbiParameters([uint256, uint256, uint128, uint128, bytes], [position.id, liquidity, min0, min1, "0x"])]
  return { data: [modifyLiquidities([action, takePair(key)], deadline)], value: 0n }
}

/** Collects the fees: a withdrawal of nothing pays them. */
export function encodeCollect(position: Pick<Position, "id" | "pool">, deadline: bigint): PositionCall {
  const nothing = encodeAbiParameters([uint256, uint256, uint128, uint128, bytes], [position.id, 0n, 0n, 0n, "0x"])
  return { data: [modifyLiquidities([[DECREASE_LIQUIDITY, nothing], takePair(position.pool.key)], deadline)], value: 0n }
}

/** The range packed in PositionInfo: 200 bits of pool id, the upper tick, the lower tick and a flag. */
export function rangeFromInfo(info: bigint): Range {
  return { tickLower: Number(BigInt.asIntN(24, info >> 8n)), tickUpper: Number(BigInt.asIntN(24, info >> 32n)) }
}

/** The first look is short: most wallets have opened their positions lately. */
const FIRST_IDS = 50n
const MAX_IDS = 1000n

/**
 * The positions of a wallet. The contract says how many there are but not which ones, so the
 * owners are read from the newest id back until all of them are found.
 */
export async function readPositionIds(client: ChainReader, owner: Address): Promise<bigint[]> {
  const manager = { address: UNISWAP.positionManager, abi: positionManagerAbi } as const
  const [count, nextId] = await Promise.all([
    client.readContract({ ...manager, functionName: "balanceOf", args: [owner] }),
    client.readContract({ ...manager, functionName: "nextTokenId" }),
  ])
  const found: bigint[] = []
  let size = FIRST_IDS
  for (let end = nextId; end > 1n && BigInt(found.length) < count;) {
    const start = end > size ? end - size : 1n
    const ids = Array.from({ length: Number(end - start) }, (_, i) => end - 1n - BigInt(i))
    const owners = await client.multicall({
      contracts: ids.map((id) => ({ ...manager, functionName: "ownerOf" as const, args: [id] as const })),
      batchSize: 0,
    })
    // Burned positions have no owner.
    owners.forEach((result, i) => { if (result.status === "success" && sameAddress(result.result, owner)) found.push(ids[i]) })
    end = start
    size = MAX_IDS
  }
  return found
}

export async function readPositions(client: ChainReader, ids: readonly bigint[]): Promise<Position[]> {
  const infos = await Promise.all(ids.map((id) =>
    client.readContract({ address: UNISWAP.positionManager, abi: positionManagerAbi, functionName: "getPoolAndPositionInfo", args: [id] }),
  ))
  const pools = await readPools(client, infos.map(([key]) => key))
  return Promise.all(ids.map(async (id, i): Promise<Position> => {
    const range = rangeFromInfo(infos[i][1])
    const { tickLower, tickUpper } = range
    const pool = pools[i]
    const [[liquidity, before0, before1], [now0, now1]] = await Promise.all([
      client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getPositionInfo", args: [pool.id, UNISWAP.positionManager, tickLower, tickUpper, positionSalt(id)] }),
      client.readContract({ address: UNISWAP.stateView, abi: stateViewAbi, functionName: "getFeeGrowthInside", args: [pool.id, tickLower, tickUpper] }),
    ])
    return {
      id, pool, liquidity, ...range,
      amounts: amountsForLiquidity(liquidity, pool.sqrtPriceX96, range),
      fees: [feesOwed(liquidity, now0, before0), feesOwed(liquidity, now1, before1)],
    }
  }))
}
