"use client"

import { Fragment, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowDownUp } from "lucide-react"
import { parseEther } from "viem"
import { useChainReader } from "@/hooks/useChainReader"
import ConnectWallet from "@/components/ConnectWallet"
import { TokenMark } from "@/components/ui/Emblem"
import { Fact } from "@/components/ui/Fact"
import { HoverLink } from "@/components/ui/HoverLink"
import { Presence, TURN_MS } from "@/components/ui/Presence"
import { rememberTokens } from "@/hooks/useRecentTokens"
import { newDeadline, UNISWAP_KEY, useBalances, useSendSwap, useSlippage, useSpending } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { isUserRejection } from "@/lib/userRejection"
import { UNISWAP } from "@/lib/uniswap/contracts"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount, formatNumber, formatPercent, parseAmount, toField } from "@/lib/uniswap/format"
import { feeLabel, readPools } from "@/lib/uniswap/pools"
import { bestQuote, encodeSwap, findRoutes, swapPoolKeys, withSlippage, type Quote } from "@/lib/uniswap/swap"
import { isNative, listedToken, pairPath, sameAddress, type Token } from "@/lib/uniswap/tokens"
import { AmountSlab } from "./AmountSlab"
import { Slippage } from "./Slippage"

const TokenPicker = dynamic(() => import("./TokenPicker"), { ssr: false })

/** Kept for the gas when all the ETH is swapped. */
const GAS_RESERVE = parseEther("0.005")
const HIGH_IMPACT = 0.05
const QUOTE_EVERY_MS = 15_000

/** The token paid and the token received. */
export type Pair = readonly [Token, Token]

/** The pair with `token` on one side. Choosing the token of the other side turns the swap around. */
export function pairWith(pair: Pair, side: 0 | 1, token: Token): Pair {
  if (sameAddress(token.address, pair[1 - side].address)) return [pair[1], pair[0]]
  return side === 0 ? [token, pair[1]] : [pair[0], token]
}

/** The value once it has been still for a moment. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function SwapForm({ pair, onPair }: { pair: Pair; onPair: (pair: Pair) => void }) {
  const [tokenIn, tokenOut] = pair
  const [text, setText] = useState("")
  const [picking, setPicking] = useState<0 | 1 | null>(null)
  const payButton = useRef<HTMLButtonElement>(null)
  const receiveButton = useRef<HTMLButtonElement>(null)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [slippage] = useSlippage()

  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { isConnected, chainId } = useWallet()
  const balanceOf = useBalances(pair)
  const spend = useSpending()
  const sendSwap = useSendSwap()

  const pools = useQuery({
    queryKey: [UNISWAP_KEY, "swap-pools", tokenIn.address, tokenOut.address],
    enabled: !!client,
    refetchInterval: QUOTE_EVERY_MS,
    queryFn: async () => findRoutes(await readPools(client!, swapPoolKeys(tokenIn, tokenOut)), tokenIn.address, tokenOut.address),
  })
  const amountIn = parseAmount(text, tokenIn.decimals) ?? 0n
  const asked = useSettled(amountIn, 250)
  const quoting = useQuery({
    // Read again whenever the pools are.
    queryKey: [UNISWAP_KEY, "quote", tokenIn.address, tokenOut.address, asked.toString(), pools.dataUpdatedAt],
    enabled: !!client && asked > 0n && !!pools.data?.length,
    placeholderData: keepPreviousData,
    queryFn: () => bestQuote(client!, pools.data!, asked),
  })

  const noPools = pools.data?.length === 0
  // The one shown may still be that of the amount or the tokens from before.
  const last = amountIn > 0n && !noPools ? quoting.data : undefined
  const sameTokens = last && sameAddress(last.route.tokens[0], tokenIn.address) && sameAddress(last.route.tokens[last.route.tokens.length - 1], tokenOut.address)
  const quote = sameTokens ? last : undefined
  const stale = !!quote && quote.amountIn !== amountIn
  const minimumOut = quote && withSlippage(quote.amountOut, slippage)
  const highImpact = !!quote && quote.priceImpact >= HIGH_IMPACT

  const balanceIn = balanceOf(tokenIn)
  const tooMuch = balanceIn !== undefined && amountIn > balanceIn

  const change = (next: Pair) => {
    setError(null)
    onPair(next)
  }
  const flip = () => {
    if (quote && !stale) setText(toField(quote.amountOut, tokenOut.decimals, 6))
    change([tokenOut, tokenIn])
  }
  const usePart = (percent: number) => {
    const part = ((balanceIn ?? 0n) * BigInt(percent)) / 100n
    const most = isNative(tokenIn.address) ? (balanceIn ?? 0n) - GAS_RESERVE : part
    setText(toField(part < most ? part : most > 0n ? most : 0n, tokenIn.decimals))
    setError(null)
  }

  const swap = async () => {
    if (!quote || !minimumOut || stale) return
    setError(null)
    try {
      setStep("Checking your permissions…")
      const deadline = newDeadline()
      const permit = await spend(UNISWAP.universalRouter, [{ token: tokenIn, amount: quote.amountIn }], deadline, setStep)
      setStep("Confirm the swap in your wallet")
      await sendSwap(encodeSwap(quote, minimumOut, permit), deadline, {
        pending: `Swapping ${tokenIn.symbol} for ${tokenOut.symbol}…`,
        done: `Swapped ${formatAmount(quote.amountIn, tokenIn.decimals)} ${tokenIn.symbol} for ${tokenOut.symbol}`,
        failed: "The swap failed",
      })
      rememberTokens(pair)
      setText("")
    } catch (reason) {
      if (!isUserRejection(reason)) setError(await uniswapErrorMessage(reason, "The swap could not be sent. Try again."))
      // The price may be what changed.
      void pools.refetch()
    } finally {
      setStep(null)
    }
  }

  const ready = !!quote && !stale && !tooMuch && !step
  let label = `Swap ${tokenIn.symbol} for ${tokenOut.symbol}`
  if (step) label = step
  else if (amountIn === 0n) label = "Enter an amount"
  else if (tooMuch) label = `Not enough ${tokenIn.symbol}`
  else if (quote && !stale) label = highImpact ? "Swap anyway" : label
  else if (noPools) label = "No pool for this pair"
  else if (quoting.data === null && !quoting.isFetching) label = "Amount too large"
  else label = "Looking for the best price…"

  return (
    <>
      <form className="swap-form" onSubmit={(e) => { e.preventDefault(); if (ready) void swap() }}>
        <AmountSlab title="You pay" token={tokenIn} balance={balanceIn} disabled={!!step} onChoose={() => setPicking(0)} chooser={payButton} onPart={usePart} aside={<Slippage />}>
          <input
            className="figure" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of ${tokenIn.symbol} to pay`}
            value={text} maxLength={40} onChange={(e) => { setText(e.target.value); setError(null) }}
          />
        </AmountSlab>
        <button type="button" className="flip" disabled={!!step} onClick={flip} aria-label="Swap the other way round"><ArrowDownUp size={18} /></button>
        <AmountSlab title="You receive" token={tokenOut} balance={balanceOf(tokenOut)} disabled={!!step} onChoose={() => setPicking(1)} chooser={receiveButton}>
          <output className="figure" data-empty={quote ? undefined : ""} data-stale={stale ? "" : undefined}>{quote ? formatAmount(quote.amountOut, tokenOut.decimals) : "0"}</output>
        </AmountSlab>

        {isConnected && chainId === DATA_CHAIN_ID
          ? <button className="action wide" disabled={!ready} aria-live="polite">{label}</button>
          : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
        {error && <p className="note failure" role="alert">{error}</p>}
        {highImpact && <p className="note failure">This swap is large for the pool: you would lose about {formatPercent(quote.priceImpact)} to the price. A smaller amount gets a better one.</p>}
        {pools.isError && <p className="note failure">The pools could not be read. <button type="button" className="quiet" onClick={() => pools.refetch()}>Try again</button></p>}
        {noPools && (
          <p className="note">
            There is no pool with {tokenIn.symbol} and {tokenOut.symbol} yet.{" "}
            <HoverLink className="text-(--accent) underline underline-offset-3" href={`/pools/new/${pairPath(tokenIn, tokenOut)}`}>Create the first one</HoverLink>
          </p>
        )}
        {quote && minimumOut
          ? <Terms quote={quote} minimumOut={minimumOut} pair={pair} highImpact={highImpact} />
          : !noPools && !error && <p className="note">Hypermarket adds no fee. What each pool charges goes to those who provide its liquidity.</p>}
      </form>
      <Presence closeMs={TURN_MS}>{picking !== null && <TokenPicker key={picking} origin={picking === 0 ? payButton : receiveButton} onPick={(token) => { rememberTokens([token]); change(pairWith(pair, picking, token)) }} onClose={() => setPicking(null)} />}</Presence>
    </>
  )
}

/** What the swap costs and which pools it goes through. */
function Terms({ quote, minimumOut, pair: [tokenIn, tokenOut], highImpact }: { quote: Quote; minimumOut: bigint; pair: Pair; highImpact: boolean }) {
  const rate = (Number(quote.amountOut) / 10 ** tokenOut.decimals) / (Number(quote.amountIn) / 10 ** tokenIn.decimals)
  const { pools, tokens } = quote.route
  // A route only goes through tokens of the list.
  const tokenAt = (i: number) => (i === 0 ? tokenIn : i === tokens.length - 1 ? tokenOut : listedToken(tokens[i])!)
  return (
    <div className="terms">
      <p className="route" aria-label={`Through ${pools.map(({ key }, i) => `the ${feeLabel(key.fee)} pool to ${tokenAt(i + 1).symbol}`).join(", then ")}`}>
        <TokenMark token={tokenIn} />
        {pools.map(({ id, key }, i) => <Fragment key={id}><span>{feeLabel(key.fee)}</span><TokenMark token={tokenAt(i + 1)} /></Fragment>)}
      </p>
      <dl className="facts">
        <Fact label="Rate">1 {tokenIn.symbol} = {formatNumber(rate)} {tokenOut.symbol}</Fact>
        <Fact label="You receive at least">{formatAmount(minimumOut, tokenOut.decimals)} {tokenOut.symbol}</Fact>
        <Fact label="Price impact"><span className={highImpact ? "failure" : undefined}>{formatPercent(quote.priceImpact)}</span></Fact>
        <Fact label="Goes to liquidity providers">{formatPercent(quote.feeRate)}</Fact>
      </dl>
    </div>
  )
}
