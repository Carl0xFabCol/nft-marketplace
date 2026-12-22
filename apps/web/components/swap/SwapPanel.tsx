"use client"

import { useEffect, useState, type ReactNode } from "react"
import dynamic from "next/dynamic"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ArrowRightLeft, ChevronDown } from "lucide-react"
import { parseEther } from "viem"
import { usePublicClient } from "wagmi"
import ConnectWallet from "@/components/ConnectWallet"
import { Carving, TokenEmblem } from "@/components/ui/Emblem"
import { Fact } from "@/components/ui/Fact"
import { HoverLink } from "@/components/ui/HoverLink"
import { Presence } from "@/components/ui/Presence"
import { newDeadline, UNISWAP_KEY, useBalances, useSendSwap, useSlippage, useSpending } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { isUserRejection } from "@/lib/contractErrors"
import { UNISWAP } from "@/lib/uniswap/contracts"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount, formatNumber, formatPercent, parseAmount, toField } from "@/lib/uniswap/format"
import { feeLabel, readPools } from "@/lib/uniswap/pools"
import { bestQuote, encodeSwap, findRoutes, swapPoolKeys, withSlippage } from "@/lib/uniswap/swap"
import { isNative, listedToken, MARKET, NATIVE, pairPath, sameAddress, TOKENS, type Token } from "@/lib/uniswap/tokens"
import { Slippage } from "./Slippage"

const TokenPicker = dynamic(() => import("./TokenPicker"), { ssr: false })

/** Kept for the gas when all the ETH is swapped. */
const GAS_RESERVE = parseEther("0.005")
const HIGH_IMPACT = 0.05
const QUOTE_EVERY_MS = 15_000

/** The value once it has been still for a moment. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function SwapPanel({ from = NATIVE, to }: { from?: Token; to?: Token }) {
  const [tokenIn, setTokenIn] = useState(from)
  const [tokenOut, setTokenOut] = useState(to ?? [MARKET, ...TOKENS].find((token) => token && !sameAddress(token.address, from.address))!)
  const [text, setText] = useState("")
  const [picking, setPicking] = useState<"in" | "out" | null>(null)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [slippage] = useSlippage()

  const client = usePublicClient({ chainId: DATA_CHAIN_ID })
  const { isConnected, chainId } = useWallet()
  const balanceOf = useBalances([tokenIn, tokenOut])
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
  const rate = quote && (Number(quote.amountOut) / 10 ** tokenOut.decimals) / (Number(quote.amountIn) / 10 ** tokenIn.decimals)

  const balanceIn = balanceOf(tokenIn)
  const balanceOut = balanceOf(tokenOut)
  const spendable = balanceIn === undefined ? undefined : isNative(tokenIn.address) ? (balanceIn > GAS_RESERVE ? balanceIn - GAS_RESERVE : 0n) : balanceIn
  const tooMuch = balanceIn !== undefined && amountIn > balanceIn

  const choose = (side: "in" | "out", token: Token) => {
    setError(null)
    const other = side === "in" ? tokenOut : tokenIn
    // Choosing the token of the other side turns the swap around.
    if (sameAddress(token.address, other.address)) return flip()
    if (side === "in") setTokenIn(token)
    else setTokenOut(token)
  }
  const flip = () => {
    setTokenIn(tokenOut)
    setTokenOut(tokenIn)
    setText(quote && !stale ? toField(quote.amountOut, tokenOut.decimals, 6) : text)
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
      setText("")
    } catch (reason) {
      if (!isUserRejection(reason)) setError(uniswapErrorMessage(reason, "The swap could not be sent. Try again."))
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
      <Carving />
      <form className="swap-stand" onSubmit={(e) => { e.preventDefault(); if (ready) void swap() }}>
        <Bay title="You pay" token={tokenIn} busy={!!step} onChoose={() => setPicking("in")}>
          <input
            className="figure" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of ${tokenIn.symbol} to pay`}
            value={text} maxLength={40} onChange={(e) => { setText(e.target.value); setError(null) }}
          />
          <p>
            {balanceIn !== undefined && <>Balance {formatAmount(balanceIn, tokenIn.decimals)}{" "}
              <button type="button" className="quiet ml-1" onClick={() => setText(toField(spendable ?? 0n, tokenIn.decimals))}>Max</button></>}
          </p>
        </Bay>
        <button type="button" className="flip" disabled={!!step} onClick={flip} aria-label="Swap the other way round"><ArrowRightLeft size={20} /></button>
        <Bay title="You receive" token={tokenOut} busy={!!step} onChoose={() => setPicking("out")}>
          <output className="figure" data-stale={stale ? "" : undefined}>{quote ? formatAmount(quote.amountOut, tokenOut.decimals) : <span className="opacity-35">0</span>}</output>
          <p>{balanceOut !== undefined && `Balance ${formatAmount(balanceOut, tokenOut.decimals)}`}</p>
        </Bay>

        <div className="receipt">
          <dl className="facts">
            <Fact label="Rate">{rate ? `1 ${tokenIn.symbol} = ${formatNumber(rate)} ${tokenOut.symbol}` : "—"}</Fact>
            <Fact label="You receive at least">{minimumOut ? `${formatAmount(minimumOut, tokenOut.decimals)} ${tokenOut.symbol}` : "—"}</Fact>
            <Fact label="Price impact"><span className={highImpact ? "failure" : undefined}>{quote ? formatPercent(quote.priceImpact) : "—"}</span></Fact>
            <Fact label="Goes to liquidity providers">{quote ? formatPercent(quote.feeRate) : "—"}</Fact>
            <Fact label="Through">{quote ? quote.route.pools.map(({ key }, i) => {
              const next = quote.route.tokens[i + 1]
              const between = i < quote.route.pools.length - 1 ? listedToken(next)?.symbol : null
              return <span key={i}>{i > 0 && ", then "}the {feeLabel(key.fee)} pool{between && ` to ${between}`}</span>
            }) : "—"}</Fact>
          </dl>
          <Slippage />
          {noPools && (
            <p className="note">
              There is no pool with {tokenIn.symbol} and {tokenOut.symbol} yet.{" "}
              <HoverLink className="text-(--accent) underline underline-offset-3" href={`/pools/new/${pairPath(tokenIn, tokenOut)}`}>Create the first one</HoverLink>
            </p>
          )}
          {highImpact && <p className="note failure">This swap is large for the pool: you would lose about {formatPercent(quote.priceImpact)} to the price. A smaller amount gets a better one.</p>}
          {pools.isError && <p className="note failure">The pools could not be read. <button type="button" className="quiet" onClick={() => pools.refetch()}>Try again</button></p>}
          {isConnected && chainId === DATA_CHAIN_ID
            ? <button className="action wide" disabled={!ready} aria-live="polite">{label}</button>
            : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
          {error && <p className="note failure" role="alert">{error}</p>}
        </div>
      </form>
      <Presence>{picking && <TokenPicker onPick={(token) => choose(picking, token)} onClose={() => setPicking(null)} />}</Presence>
    </>
  )
}

function Bay({ title, token, busy, onChoose, children }: { title: string; token: Token; busy: boolean; onChoose: () => void; children: ReactNode }) {
  return (
    <section className="bay" aria-label={title} inert={busy}>
      <TokenEmblem token={token} />
      <p>{title}</p>
      <button type="button" className="token-choice" onClick={onChoose} aria-label={`${title}: ${token.symbol}. Choose another token`}>{token.symbol} <ChevronDown size={18} /></button>
      {children}
    </section>
  )
}
