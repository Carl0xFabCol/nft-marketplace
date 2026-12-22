"use client"

import { useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightLeft } from "lucide-react"
import { usePublicClient } from "wagmi"
import ConnectWallet from "@/components/ConnectWallet"
import { Slippage } from "@/components/swap/Slippage"
import { Fact } from "@/components/ui/Fact"
import { newDeadline, UNISWAP_KEY, useSendPosition, useSlippage, useSpending } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { isUserRejection } from "@/lib/contractErrors"
import { UNISWAP } from "@/lib/uniswap/contracts"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount, formatNumber, formatPercent } from "@/lib/uniswap/format"
import { maxDeposit, priceFromSqrt, sqrtPriceFromText, tickAtSqrtPrice, type Range } from "@/lib/uniswap/math"
import { poolId, poolKey, readPools } from "@/lib/uniswap/pools"
import { encodeMint } from "@/lib/uniswap/positions"
import { DepositFields } from "./DepositFields"
import { LiquidityChart } from "./LiquidityChart"
import { RangeFields, wholeRange } from "./RangeFields"
import { useDeposit, type Tokens } from "./useDeposit"

interface Props {
  /** In the order of the pool. Null until both are chosen. */
  tokens: Tokens | null
  tier: { fee: number; tickSpacing: number }
  /** What comes before the range, as the choice of the tokens. */
  children?: ReactNode
}

const Q192 = 1n << 192n

/** Opens a position in a pool, and creates the pool if there is none. Give it a new `key` for another pool. */
export function PositionEditor({ tokens, tier, children }: Props) {
  const client = usePublicClient({ chainId: DATA_CHAIN_ID })
  const router = useRouter()
  const pathname = usePathname()
  const { address: owner, isConnected, chainId } = useWallet()
  const [slippage] = useSlippage()
  const spend = useSpending()
  const send = useSendPosition()

  const [turned, setTurned] = useState<boolean | null>(null)
  const [startText, setStartText] = useState("")
  const [chosen, setChosen] = useState<Range | null>(null)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const key = tokens && poolKey(tokens[0], tokens[1], tier)
  const id = key && poolId(key)
  const reading = useQuery({
    queryKey: [UNISWAP_KEY, "pool", id],
    enabled: !!client && !!key,
    refetchInterval: 15_000,
    queryFn: async () => (await readPools(client!, [key!]))[0] ?? null,
  })
  const pool = reading.data
  const isNew = pool === null

  // By default, the way round that gives a price above one.
  const inverted = turned ?? (!!pool && !!tokens && priceFromSqrt(pool.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals) < 1)
  const typedPrice = isNew && tokens ? sqrtPriceFromText(startText.replace(",", "."), tokens[inverted ? 1 : 0].decimals, tokens[inverted ? 0 : 1].decimals) : null
  const sqrtPriceX96 = pool?.sqrtPriceX96 ?? (typedPrice && inverted ? Q192 / typedPrice : typedPrice)
  const tick = pool?.tick ?? (sqrtPriceX96 ? tickAtSqrtPrice(sqrtPriceX96) : null)
  const range = chosen ?? wholeRange(tier.tickSpacing)
  const deposit = useDeposit(tokens, sqrtPriceX96, range)
  const { amounts, liquidity, missing } = deposit

  const outside = tick !== null && (tick < range.tickLower || tick >= range.tickUpper)
  const [base, quote] = tokens ? (inverted ? [tokens[1], tokens[0]] : tokens) : []
  const price = tokens && sqrtPriceX96 ? priceFromSqrt(sqrtPriceX96, tokens[0].decimals, tokens[1].decimals) : null

  const submit = async () => {
    if (!tokens || !key || !id || !owner || !sqrtPriceX96 || liquidity === 0n) return
    setError(null)
    try {
      setStep("Checking your permissions…")
      const deadline = newDeadline()
      const most = maxDeposit(liquidity, sqrtPriceX96, range, slippage)
      const permit = await spend(UNISWAP.positionManager, tokens.map((token, i) => ({ token, amount: most[i] })), deadline, setStep)
      setStep("Confirm the deposit in your wallet")
      await send(encodeMint(key, range, { liquidity, sqrtPriceX96, slippageBps: slippage, deadline: BigInt(deadline), permit, owner, ethAvailable: deposit.ethAvailable }, isNew), {
        pending: isNew ? "Creating the pool…" : "Adding liquidity…",
        done: isNew ? `Pool of ${tokens[0].symbol} and ${tokens[1].symbol} created` : "Liquidity added",
        failed: isNew ? "The pool was not created" : "The liquidity was not added",
      })
      deposit.clear()
      if (pathname === `/pools/${id}`) router.refresh()
      else router.push(`/pools/${id}`)
    } catch (reason) {
      if (!isUserRejection(reason)) setError(uniswapErrorMessage(reason, "The deposit could not be sent. Try again."))
      // The price may be what changed.
      void reading.refetch()
    } finally {
      setStep(null)
    }
  }

  const ready = !step && liquidity > 0n && !missing && !!sqrtPriceX96
  let label = isNew ? "Create the pool" : "Add liquidity"
  if (step) label = step
  else if (!tokens) label = "Choose the two tokens"
  else if (pool === undefined) label = "Reading the pool…"
  else if (!sqrtPriceX96) label = "Set the starting price"
  else if (liquidity === 0n) label = "Enter an amount"
  else if (missing) label = `Not enough ${missing.symbol}`

  return (
    <form className="pool-grid" onSubmit={(e) => { e.preventDefault(); if (ready) void submit() }}>
      <div className="grid gap-9 content-start min-w-0">
        {children}
        {tokens && isNew && base && quote && (
          <section className="grid gap-3">
            <h2 className="text-2xl">Starting price</h2>
            <p className="note max-w-[60ch]">This pool does not exist yet, so you decide its price. Both amounts you deposit should be worth the same: if the price is off, the first trader keeps the difference.</p>
            <label className="field min-h-[58px]! max-w-[520px]">
              <span className="whitespace-nowrap">1 {base.symbol} =</span>
              <input className="text-xl font-medium" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Price of 1 ${base.symbol} in ${quote.symbol}`} value={startText} maxLength={40} onChange={(e) => setStartText(e.target.value)} />
              <span className="text-(--muted)">{quote.symbol}</span>
              <button type="button" className="quiet p-1" aria-label={`Give the price of 1 ${quote.symbol} instead`} onClick={() => { setTurned(!inverted); setStartText("") }}><ArrowRightLeft size={17} /></button>
            </label>
          </section>
        )}
        {tokens && tick !== null && (
          <section className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl">Price range</h2>
              {pool && (
                <div className="period" role="group" aria-label="How to read prices">
                  <button type="button" aria-pressed={!inverted} onClick={() => setTurned(false)}>{tokens[1].symbol} per {tokens[0].symbol}</button>
                  <button type="button" aria-pressed={inverted} onClick={() => setTurned(true)}>{tokens[0].symbol} per {tokens[1].symbol}</button>
                </div>
              )}
            </div>
            <p className="note max-w-[60ch]">Your liquidity earns fees while the price is inside this range. A narrower one earns more with the same money, and stops sooner.</p>
            {pool && <LiquidityChart pool={pool} tokens={tokens} inverted={inverted} range={range} onChange={setChosen} />}
            <RangeFields tick={tick} tickSpacing={tier.tickSpacing} tokens={tokens} inverted={inverted} range={range} onChange={setChosen} />
            {outside && <p className="note warning">The current price is outside this range. The position earns nothing until the price gets in.</p>}
          </section>
        )}
        {reading.isError && <p className="note failure">The pool could not be read. <button type="button" className="quiet" onClick={() => reading.refetch()}>Try again</button></p>}
      </div>

      <aside className="receipt">
        <h2 className="text-2xl">{isNew ? "First deposit" : "Add liquidity"}</h2>
        {tokens ? <DepositFields deposit={deposit} disabled={!!step} /> : <p className="note">Choose the two tokens of the pool to say how much of each you put in.</p>}
        <dl className="facts">
          <Fact label="Price">{price && tokens && base && quote ? `1 ${base.symbol} = ${formatNumber(inverted ? 1 / price : price)} ${quote.symbol}` : "—"}</Fact>
          <Fact label="You deposit">{liquidity > 0n && tokens ? tokens.map((token, i) => amounts[i] > 0n && <span className="block" key={token.address}>{formatAmount(amounts[i], token.decimals)} {token.symbol}</span>) : "—"}</Fact>
          <Fact label="Your part of the liquidity in range">{liquidity > 0n && !outside ? formatPercent(Number(liquidity) / (Number(liquidity) + Number(pool?.liquidity ?? 0n))) : "—"}</Fact>
        </dl>
        <Slippage />
        {isConnected && chainId === DATA_CHAIN_ID
          ? <button className="action wide" disabled={!ready} aria-live="polite">{label}</button>
          : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
        {error && <p className="note failure" role="alert">{error}</p>}
      </aside>
    </form>
  )
}
