// Swaps and positions against the real Uniswap v4 contracts, on an Anvil fork of Sepolia.
// Needs `anvil` on PATH and a node to fork from:
//
//   SEPOLIA_RPC_URL=https://sepolia.gateway.tenderly.co pnpm --filter @marketplace/web test:fork

import { spawn, type ChildProcess } from "node:child_process"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestClient, encodeAbiParameters, encodeFunctionData, erc20Abi, getAddress, http, keccak256, maxUint256, numberToHex, parseEther, parseUnits, publicActions, walletActions, type Address, type PublicClient } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { sepolia } from "viem/chains"
import { positionManagerAbi, UNISWAP, universalRouterAbi } from "./contracts"
import { fullRange, liquidityForAmounts, priceFromSqrt, sqrtPriceFromText, usableTick } from "./math"
import { permitToSign, permitTypedData, tokensToApprove, type Spend } from "./permit2"
import { poolId, poolKey, readLiquiditySteps, readPoolKey, readPools, readReserves, type PoolKey } from "./pools"
import { encodeCollect, encodeDecrease, encodeIncrease, encodeMint, readPositionIds, readPositions, type PositionCall } from "./positions"
import { bestQuote, encodeSwap, findRoutes, swapPoolKeys, withSlippage } from "./swap"
import { isNative, MARKET, NATIVE, TOKENS, type Token } from "./tokens"

const RPC = process.env.SEPOLIA_RPC_URL
const PORT = 8900 + Math.floor(Math.random() * 300)
const TIER = { fee: 3000, tickSpacing: 60 }
const token = (symbol: string) => TOKENS.find((t) => t.symbol === symbol)!

const account = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000d15ea5e1")
const client = createTestClient({ account, chain: sepolia, mode: "anvil", transport: http(`http://127.0.0.1:${PORT}`), pollingInterval: 100 })
  .extend(publicActions).extend(walletActions)
const reader = client as unknown as PublicClient

/** A copy of MARKET at an address of its own: on Sepolia nobody has a pool with it. */
const market: Token = { address: getAddress("0x00000000000000000000000000000000d15ea5e2"), symbol: "COPY", name: "Copy of MARKET", decimals: 18 }

let anvil: ChildProcess | undefined

const balanceOf = (who: Token) => isNative(who.address)
  ? client.getBalance({ address: account.address })
  : client.readContract({ address: who.address, abi: erc20Abi, functionName: "balanceOf", args: [account.address] })

async function mined(hash: Promise<`0x${string}`>) {
  const receipt = await client.waitForTransactionReceipt({ hash: await hash })
  expect(receipt.status).toBe("success")
  return receipt
}

const myPositions = async () => readPositions(reader, await readPositionIds(reader, account.address))

/** The next hour, by the clock of the fork. */
async function deadline() {
  return Number((await client.getBlock()).timestamp) + 3600
}

async function approve(spends: Spend[]) {
  for (const address of await tokensToApprove(reader, account.address, spends)) {
    await mined(client.writeContract({ address, abi: erc20Abi, functionName: "approve", args: [UNISWAP.permit2, maxUint256] }))
  }
  expect(await tokensToApprove(reader, account.address, spends)).toEqual([])
}

async function swap(tokenIn: Token, tokenOut: Token, amountIn: bigint) {
  const pools = await readPools(reader, swapPoolKeys(tokenIn, tokenOut))
  const quote = await bestQuote(reader, findRoutes(pools, tokenIn.address, tokenOut.address), amountIn)
  if (!quote) throw new Error(`No route from ${tokenIn.symbol} to ${tokenOut.symbol}`)
  const until = await deadline()
  const signed = isNative(tokenIn.address) ? undefined : await permitFor(UNISWAP.universalRouter, [{ token: tokenIn.address, amount: amountIn }], until)
  const before = await balanceOf(tokenOut)
  const { commands, inputs, value } = encodeSwap(quote, withSlippage(quote.amountOut, 50), signed)
  await mined(client.writeContract({ address: UNISWAP.universalRouter, abi: universalRouterAbi, functionName: "execute", args: [commands, inputs, BigInt(until)], value }))
  return { quote, received: (await balanceOf(tokenOut)) - before }
}

async function permitFor(spender: Address, spends: Spend[], until: number) {
  await approve(spends)
  const permit = await permitToSign(reader, account.address, spender, spends, until)
  return permit && { permit, signature: await account.signTypedData(permitTypedData(permit, sepolia.id)) }
}

const send = ({ data, value }: PositionCall) =>
  mined(client.sendTransaction({ to: UNISWAP.positionManager, data: encodeFunctionData({ abi: positionManagerAbi, functionName: "multicall", args: [data] }), value }))

const spendsOf = (key: PoolKey, amounts: readonly [bigint, bigint]): Spend[] =>
  [{ token: key.currency0, amount: amounts[0] }, { token: key.currency1, amount: amounts[1] }].filter((spend) => !isNative(spend.token) && spend.amount > 0n)

describe.skipIf(!RPC)("Uniswap v4 on a Sepolia fork", () => {
  beforeAll(async () => {
    anvil = spawn("anvil", ["--fork-url", RPC!, "--port", String(PORT), "--silent"], { stdio: "ignore" })
    for (let i = 0; i < 60; i++) {
      try {
        await client.getChainId()
        break
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    await client.setBalance({ address: account.address, value: parseEther("100") })
    await client.setCode({ address: market.address, bytecode: (await client.getCode({ address: MARKET!.address }))! })
    // `_balances` is the first variable of the ERC-20 of OpenZeppelin.
    const slot = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [account.address, 0n]))
    await client.setStorageAt({ address: market.address, index: slot, value: numberToHex(parseEther("100"), { size: 32 }) })
    expect(await balanceOf(market)).toBe(parseEther("100"))
  })

  afterAll(() => {
    anvil?.kill()
  })

  it("the tokens of the list are what they say", async () => {
    for (const { address, symbol, decimals } of TOKENS.filter((t) => !isNative(t.address))) {
      expect(await client.readContract({ address, abi: erc20Abi, functionName: "symbol" })).toBe(symbol)
      expect(await client.readContract({ address, abi: erc20Abi, functionName: "decimals" })).toBe(decimals)
    }
  })

  it("pays for a swap in ETH exactly what the quote said", async () => {
    const { quote, received } = await swap(NATIVE, token("USDC"), parseEther("0.01"))
    expect(received).toBe(quote.amountOut)
    expect(quote.priceImpact).toBeLessThan(0.05)
    expect(await client.getBalance({ address: UNISWAP.universalRouter })).toBe(0n)
  })

  it("swaps a token with a signature, through another one when it is better", async () => {
    const { quote, received } = await swap(token("USDC"), token("LINK"), await balanceOf(token("USDC")) as bigint)
    expect(received).toBe(quote.amountOut)
    expect(await balanceOf(token("USDC"))).toBe(0n)
  })

  it("swaps a token for ETH", async () => {
    const link = await balanceOf(token("LINK")) as bigint
    const pools = await readPools(reader, swapPoolKeys(token("LINK"), NATIVE))
    const quote = await bestQuote(reader, findRoutes(pools, token("LINK").address, NATIVE.address), link)
    const { received } = await swap(token("LINK"), NATIVE, link)
    // The gas comes out of the same balance.
    expect(received).toBeLessThanOrEqual(quote!.amountOut)
    expect(Number(received) / Number(quote!.amountOut)).toBeGreaterThan(0.9)
  })

  describe("a new pool with ETH", () => {
    const key = poolKey(NATIVE, market, TIER)
    const [tickLower, tickUpper] = fullRange(TIER.tickSpacing)
    const range = { tickLower, tickUpper }

    it("is created with its first position", async () => {
      expect(await readPools(reader, [key])).toEqual([])
      const sqrtPriceX96 = sqrtPriceFromText("1000", 18, 18)! // 1 ETH = 1,000 of the token
      const amounts = [parseEther("0.05"), parseEther("50")] as const
      const liquidity = liquidityForAmounts(...amounts, sqrtPriceX96, range)
      const until = await deadline()
      const permit = await permitFor(UNISWAP.positionManager, spendsOf(key, [amounts[0], parseEther("60")]), until)
      const [ethBefore, marketBefore] = await Promise.all([balanceOf(NATIVE), balanceOf(market)])
      const receipt = await send(encodeMint(key, range, { liquidity, sqrtPriceX96, slippageBps: 50, deadline: BigInt(until), permit, owner: account.address }, true))

      const [pool] = await readPools(reader, [key])
      expect(pool.sqrtPriceX96).toBe(sqrtPriceX96)
      expect(pool.liquidity).toBe(liquidity)
      expect(priceFromSqrt(pool.sqrtPriceX96, 18, 18)).toBeCloseTo(1000, 6)
      const gas = receipt.gasUsed * receipt.effectiveGasPrice
      // What was sent in excess came back.
      expect(ethBefore - gas - await balanceOf(NATIVE)).toBeLessThanOrEqual(amounts[0])
      expect(marketBefore - await balanceOf(market)).toBeLessThanOrEqual(amounts[1])
      expect(await client.getBalance({ address: UNISWAP.positionManager })).toBe(0n)
      expect(await readPoolKey(reader, poolId(key))).toEqual(key)

      const [reserve0, reserve1] = await readReserves(reader, key)
      expect(Number(reserve0) / 1e18).toBeCloseTo(0.05, 6)
      expect(Number(reserve1) / 1e18).toBeCloseTo(50, 3)
    })

    it("takes swaps, and its position earns the fees", async () => {
      const { quote, received } = await swap(NATIVE, market, parseEther("0.001"))
      expect(received).toBe(quote.amountOut)
      expect(quote.route.pools.map((pool) => pool.id)).toEqual([poolId(key)])
      expect(quote.feeRate).toBeCloseTo(0.003, 9)

      const [position] = await myPositions()
      expect(position.pool.id).toBe(poolId(key))
      expect([position.tickLower, position.tickUpper]).toEqual([tickLower, tickUpper])
      // 0.3% of what was paid, all of it for the only position.
      expect(Number(position.fees[0]) / 1e18).toBeCloseTo(0.000003, 9)
      expect(position.fees[1]).toBe(0n)
    })

    it("lets its owner add, collect, take out and leave", async () => {
      let [position] = await myPositions()
      const before = position.liquidity
      const { sqrtPriceX96 } = position.pool
      const added = liquidityForAmounts(parseEther("0.01"), parseEther("20"), sqrtPriceX96, range)
      let until = await deadline()
      const permit = await permitFor(UNISWAP.positionManager, spendsOf(key, [0n, parseEther("21")]), until)
      await send(encodeIncrease(position, { liquidity: added, sqrtPriceX96, slippageBps: 50, deadline: BigInt(until), permit, owner: account.address }))
      ;[position] = await myPositions()
      expect(position.liquidity).toBe(before + added)
      expect(position.fees).toEqual([0n, 0n])

      await swap(market, NATIVE, parseEther("5"))
      ;[position] = await myPositions()
      expect(position.fees[1]).toBeGreaterThan(0n)
      const marketBefore = await balanceOf(market) as bigint
      until = await deadline()
      await send(encodeCollect(position, BigInt(until)))
      expect(await balanceOf(market) as bigint - marketBefore).toBe(position.fees[1])

      ;[position] = await myPositions()
      const [, expected1] = position.amounts
      const marketMiddle = await balanceOf(market) as bigint
      await send(encodeDecrease(position, 50, 50, BigInt(await deadline())))
      const got = await balanceOf(market) as bigint - marketMiddle
      expect(Number(got) / Number(expected1)).toBeCloseTo(0.5, 9)

      ;[position] = await myPositions()
      await send(encodeDecrease(position, 100, 50, BigInt(await deadline())))
      expect(await myPositions()).toEqual([])
      const [pool] = await readPools(reader, [key])
      expect(pool.liquidity).toBe(0n)
    })
  })

  it("opens a position with two tokens, a narrow range and one signature", async () => {
    const usdc = token("USDC")
    await swap(NATIVE, usdc, parseEther("0.01"))
    await swap(NATIVE, usdc, parseEther("0.01"))
    const key = poolKey(market, usdc, { fee: 10000, tickSpacing: 200 })
    const usdcIsFirst = key.currency0 === usdc.address
    const [decimals0, decimals1] = usdcIsFirst ? [6, 18] : [18, 6]
    const sqrtPriceX96 = sqrtPriceFromText(usdcIsFirst ? "4" : "0.25", decimals0, decimals1)!
    const [first] = [Math.round(Math.log((Number(sqrtPriceX96) / 2 ** 96) ** 2) / Math.log(1.0001))]
    const range = { tickLower: usableTick(first - 2000, 200), tickUpper: usableTick(first + 2000, 200) }
    const wanted = usdcIsFirst ? [parseUnits("2", 6), parseEther("8")] as const : [parseEther("8"), parseUnits("2", 6)] as const
    const liquidity = liquidityForAmounts(...wanted, sqrtPriceX96, range)
    const until = await deadline()
    const permit = await permitFor(UNISWAP.positionManager, spendsOf(key, [wanted[0] * 2n, wanted[1] * 2n]), until)
    expect(permit?.permit.details).toHaveLength(2)
    await send(encodeMint(key, range, { liquidity, sqrtPriceX96, slippageBps: 50, deadline: BigInt(until), permit, owner: account.address }, true))

    const [pool] = await readPools(reader, [key])
    const steps = await readLiquiditySteps(reader, pool, 1)
    const filled = steps.filter((step) => step.liquidity > 0n)
    expect(filled).toEqual([{ from: range.tickLower, to: range.tickUpper, liquidity }])
  })

  it("reads how liquidity is spread in a pool with many positions", async () => {
    const [pool] = await readPools(reader, [poolKey(NATIVE, token("USDC"), TIER)])
    const steps = await readLiquiditySteps(reader, pool, 3)
    const current = steps.find((step) => step.from <= pool.tick && pool.tick < step.to)
    expect(current?.liquidity).toBe(pool.liquidity)
    for (const [i, step] of steps.entries()) {
      expect(step.liquidity).toBeGreaterThanOrEqual(0n)
      if (i > 0) expect(step.from).toBe(steps[i - 1].to)
    }
  })
})

// So that a typo in an address fails here and not in a wallet.
it("addresses are checksummed", async () => {
  for (const address of Object.values(UNISWAP) as Address[]) expect(getAddress(address)).toBe(address)
})
