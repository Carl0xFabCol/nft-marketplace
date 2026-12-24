// lib/uniswap/contracts.ts
//
// The official Uniswap v4 contracts. Addresses: https://developers.uniswap.org/docs/protocols/v4/deployments
// The signatures come from the sources verified for these very addresses. Mind the version of
// the router: 2.1 added `minHopPriceX36` to the swap parameters, and 2.0 would misread them.

import { parseAbi, type Address } from "viem"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"

interface Deployment {
  poolManager: Address
  positionManager: Address
  stateView: Address
  quoter: Address
  reservesLens: Address
  /** Universal Router 2.1.2 */
  universalRouter: Address
  permit2: Address
}

const DEPLOYMENTS: Record<number, Deployment | undefined> = {
  11155111: {
    poolManager: "0xE03A1074c86CFeDd5C142C4F04F1a1536e203543",
    positionManager: "0x429ba70129df741B2Ca2a85BC3A2a3328e5c09b4",
    stateView: "0xE1Dd9c3fA50EDB962E442f60DfBc432e24537E4C",
    quoter: "0x68aFa8b853cAa7a2D40B0F6AEE5C4DbC147C8244",
    reservesLens: "0x0000001b173C3bbF3984D417d8614E3eed34865B",
    universalRouter: "0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3",
    permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
  },
}

const deployment = DEPLOYMENTS[DATA_CHAIN_ID]
// Another chain needs its own addresses: ETH sent to these ones there would be lost.
if (!deployment) throw new Error(`Uniswap v4 has no addresses for chain ${DATA_CHAIN_ID}`)
export const UNISWAP = deployment

const POOL_KEY = "struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }"

export const stateViewAbi = parseAbi([
  "function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)",
  "function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)",
  "function getPositionInfo(bytes32 poolId, address owner, int24 tickLower, int24 tickUpper, bytes32 salt) view returns (uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128)",
  "function getFeeGrowthInside(bytes32 poolId, int24 tickLower, int24 tickUpper) view returns (uint256 feeGrowthInside0X128, uint256 feeGrowthInside1X128)",
])

export const reservesLensAbi = parseAbi([
  POOL_KEY,
  "struct PoolTVL { uint256 coreAmount0; uint256 coreAmount1; uint256 hookReserves0; uint256 hookReserves1; uint256 hookEffective0; uint256 hookEffective1; uint160 sqrtPriceX96; int24 tick; uint128 activeLiquidity; uint256 blockNumber; address statsProvider; uint16 hookPermissions; bool hasCustomAccounting; uint8 statsStatus; }",
  "struct PopulatedTick { int24 tick; int128 liquidityNet; uint128 liquidityGross; }",
  "function getPoolTVL(address manager, PoolKey key) view returns (PoolTVL result)",
  "function getPopulatedTicksInWord(address manager, PoolKey key, int16 wordPos) view returns (PopulatedTick[] populatedTicks)",
])

// Not marked `view` on chain, because it undoes a real swap to measure it, but only ever called.
export const quoterAbi = parseAbi([
  "struct PathKey { address intermediateCurrency; uint24 fee; int24 tickSpacing; address hooks; bytes hookData; }",
  "struct QuoteExactParams { address exactCurrency; PathKey[] path; uint128 exactAmount; }",
  "function quoteExactInput(QuoteExactParams params) view returns (uint256 amountOut, uint256 gasEstimate)",
])

export const poolManagerAbi = parseAbi([
  "event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)",
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)",
])

export const universalRouterAbi = parseAbi([
  "function execute(bytes commands, bytes[] inputs, uint256 deadline) payable",
  "error TransactionDeadlinePassed()",
  "error ExecutionFailed(uint256 commandIndex, bytes message)",
  "error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)",
])

export const permit2Abi = parseAbi([
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
])

export const positionManagerAbi = parseAbi([
  POOL_KEY,
  "struct PermitDetails { address token; uint160 amount; uint48 expiration; uint48 nonce; }",
  "struct PermitBatch { PermitDetails[] details; address spender; uint256 sigDeadline; }",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function initializePool(PoolKey key, uint160 sqrtPriceX96) payable returns (int24)",
  "function permitBatch(address owner, PermitBatch _permitBatch, bytes signature) payable returns (bytes err)",
  "function modifyLiquidities(bytes unlockData, uint256 deadline) payable",
  "function nextTokenId() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 id) view returns (address owner)",
  "function getPoolAndPositionInfo(uint256 tokenId) view returns (PoolKey poolKey, uint256 info)",
  "function poolKeys(bytes25 poolId) view returns (address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)",
  "error DeadlinePassed(uint256 deadline)",
  "error MaximumAmountExceeded(uint128 maximumAmount, uint128 amountRequested)",
  "error MinimumAmountInsufficient(uint128 minimumAmount, uint128 amountReceived)",
])
