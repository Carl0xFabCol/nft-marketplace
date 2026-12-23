import type { Token } from "@/lib/uniswap/tokens"

/** Which way round prices are read: token1 for one token0 or, inverted, token0 for one token1. */
export const priceUnit = ([token0, token1]: readonly [Token, Token], inverted: boolean) =>
  inverted ? `${token0.symbol} per ${token1.symbol}` : `${token1.symbol} per ${token0.symbol}`

/** The price the way round that gives a number above one: "47,461 USDC per ETH". */
export function readablePrice(price: number, tokens: readonly [Token, Token]) {
  const inverted = price < 1
  return { value: inverted ? 1 / price : price, unit: priceUnit(tokens, inverted) }
}
