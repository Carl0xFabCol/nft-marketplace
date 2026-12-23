"use client"

import { useState } from "react"
import { parseEther } from "viem"
import { useBalances } from "@/hooks/useUniswap"
import { parseAmount, toField } from "@/lib/uniswap/format"
import { amountsForLiquidity, liquidityForAmounts, pairedAmount, type Range } from "@/lib/uniswap/math"
import { isNative, type Token } from "@/lib/uniswap/tokens"

/** Kept for the gas of the deposit. */
const GAS_RESERVE = parseEther("0.01")

export type Tokens = readonly [Token, Token]

/** The two amounts of a deposit: one is typed and the price and the range say the other. */
export function useDeposit(tokens: Tokens | null, sqrtPriceX96: bigint | null, range: Range | null) {
  const [typed, setTyped] = useState<{ side: 0 | 1; text: string }>({ side: 0, text: "" })
  const balanceOf = useBalances(tokens ?? [])
  const known = tokens && sqrtPriceX96 !== null && range

  /** False for the token that the range does not take at this price. */
  const taken = ([0, 1] as const).map((side) => !known || pairedAmount(1n, side, sqrtPriceX96, range) !== null)
  const side = taken[typed.side] ? typed.side : (1 - typed.side) as 0 | 1
  const text = side === typed.side ? typed.text : ""
  const amount = tokens ? parseAmount(text, tokens[side].decimals) ?? 0n : 0n
  const other = known && amount > 0n ? pairedAmount(amount, side, sqrtPriceX96, range) ?? 0n : 0n

  // What goes in is what the liquidity really takes: a few wei less than what was typed.
  const limit = 1n << 255n
  const liquidity = known && amount > 0n ? liquidityForAmounts(side === 0 ? amount : limit, side === 1 ? amount : limit, sqrtPriceX96, range) : 0n
  const amounts = known ? amountsForLiquidity(liquidity, sqrtPriceX96, range, true) : [0n, 0n] as [bigint, bigint]

  const spendable = tokens?.map((token) => {
    const balance = balanceOf(token)
    if (balance === undefined || !isNative(token.address)) return balance
    return balance > GAS_RESERVE ? balance - GAS_RESERVE : 0n
  })
  const missing = tokens?.find((_, i) => spendable?.[i] !== undefined && amounts[i] > spendable[i]!)

  return {
    amounts, liquidity,
    /** The token there is not enough of. */
    missing,
    ethAvailable: tokens && isNative(tokens[0].address) ? spendable?.[0] : undefined,
    fields: tokens?.map((token, i) => ({
      token,
      taken: taken[i],
      text: i === side ? text : other > 0n ? toField(other, token.decimals, 6) : "",
      balance: balanceOf(token),
      type: (value: string) => setTyped({ side: i as 0 | 1, text: value }),
      usePart: (percent: number) => {
        const [part, most] = [((balanceOf(token) ?? 0n) * BigInt(percent)) / 100n, spendable?.[i] ?? 0n]
        setTyped({ side: i as 0 | 1, text: toField(part < most ? part : most, token.decimals) })
      },
    })),
    clear: () => setTyped({ side: 0, text: "" }),
  }
}

export type Deposit = ReturnType<typeof useDeposit>
