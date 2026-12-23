"use client"

import { useState, type ReactNode } from "react"
import dynamic from "next/dynamic"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightLeft } from "lucide-react"
import { useChainReader } from "@/hooks/useChainReader"
import ConnectWallet from "@/components/ConnectWallet"
import { Slippage } from "@/components/swap/Slippage"
import { Fact } from "@/components/ui/Fact"
import { newDeadline, UNISWAP_KEY, useSendPosition, useSlippage, useSpending } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { isUserRejection } from "@/lib/userRejection"
import { UNISWAP } from "@/lib/uniswap/contracts"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount, formatNumber, formatPercent } from "@/lib/uniswap/format"
import { maxDeposit, priceFromSqrt, rangeApr, sqrtPriceFromText, tickAtSqrtPrice, type Range } from "@/lib/uniswap/math"
import { poolId, poolKey, readPools, type PoolState } from "@/lib/uniswap/pools"
import { encodeMint } from "@/lib/uniswap/positions"
import type { PricePoint } from "@/lib/uniswap/trades"
import { DepositFields } from "./DepositFields"
import { PoolChart } from "./PoolChart"
import { priceUnit } from "./price"
import { presetRange, RangeFields, RangePresets, type Preset } from "./RangeFields"
import { useDeposit, type Tokens } from "./useDeposit"

const PoolSwap = dynamic(() => import("./PoolSwap"), { ssr: false, loading: () => <p className="note min-h-[420px]">Loading…</p> })

/** What the server knows of a pool. */
export interface KnownPool {
  state: PoolState
  /** Epoch ms. */
  readAt: number
  yearlyFees: number | null
  line: PricePoint[]
}

interface Props {
  /** In the order of the pool. Null until both are chosen. */
  tokens: Tokens | null
  tier: { fee: number; tickSpacing: number }
  known?: KnownPool
  /** What comes before the range, as the choice of the tokens. */
  children?: ReactNode
  /** What comes after it. */
  after?: ReactNode
}

const Q192 = 1n << 192n

/** Opens a position in a pool, and creates the pool if there is none. Give it a new `key` for another pool. */
export function PositionEditor({ tokens, tier, known, children, after }: Props) {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const router = useRouter()
  const pathname = usePathname()
  const { address: owner, isConnected, chainId } = useWallet()
  const [slippage] = useSlippage()
  const spend = useSpending()
  const send = useSendPosition()

  const [swapping, setSwapping] = useState(false)
  const [turned, setTurned] = useState<boolean | null>(null)
  const [startText, setStartText] = useState("")
  const [chosen, setChosen] = useState<{ range: Range; preset: Preset | null } | null>(null)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { tickSpacing } = tier
  const key = tokens && poolKey(tokens[0], tokens[1], tier)
  const id = key && poolId(key)
  const reading = useQuery({
    queryKey: [UNISWAP_KEY, "pool", id],
    enabled: !!client && !!key,
    refetchInterval: 15_000,
    initialData: known?.state,
    initialDataUpdatedAt: known?.readAt,
    queryFn: async (): Promise<PoolState | null> => (await readPools(client!, [key!]))[0] ?? null,
  })
  const pool = reading.data
  const isNew = pool === null

  // By default, the way round that gives a price above one.
  const inverted = turned ?? (!!pool && !!tokens && priceFromSqrt(pool.sqrtPriceX96, tokens[0].decimals, tokens[1].decimals) < 1)
  // Set once, so that the range stays where it is while the price moves.
  if (!chosen && pool) setChosen({ range: presetRange("wide", pool.tick, tickSpacing, inverted), preset: "wide" })

  const typedPrice = isNew && tokens ? sqrtPriceFromText(startText.replace(",", "."), tokens[inverted ? 1 : 0].decimals, tokens[inverted ? 0 : 1].decimals) : null
  const sqrtPriceX96 = pool?.sqrtPriceX96 ?? (typedPrice && inverted ? Q192 / typedPrice : typedPrice)
  const tick = pool?.tick ?? (sqrtPriceX96 ? tickAtSqrtPrice(sqrtPriceX96) : null)
  const range = chosen?.range ?? presetRange("whole", 0, tickSpacing, inverted)
  const deposit = useDeposit(tokens, sqrtPriceX96, range)
  const { amounts, liquidity, missing } = deposit

  const outside = tick !== null && (tick < range.tickLower || tick >= range.tickUpper)
  const [base, quote] = tokens ? (inverted ? [tokens[1], tokens[0]] : tokens) : []
  const setRange = (next: Range) => setChosen({ range: next, preset: null })
  /** With `added` liquidity on top of what there is to share the fees with. */
  const aprOf = (of: Range, added = 0) => (pool && known && known.yearlyFees !== null ? rangeApr(pool.sqrtPriceX96, of, known.yearlyFees, Number(pool.liquidity) + added) : null)
  const apr = aprOf(range, Number(liquidity))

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
      if (!isUserRejection(reason)) setError(await uniswapErrorMessage(reason, "The deposit could not be sent. Try again."))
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
    <div className="pool-grid">
      <div className="pool-main">
        {children}
        {tokens && isNew && base && quote && (
          <section className="grid gap-3">
            <h2>Starting price</h2>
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
          <section className="range">
            <header>
              <h2>Price range</h2>
              {pool && (
                <div className="period" role="group" aria-label="How to read prices">
                  {[false, true].map((way) => <button key={String(way)} type="button" aria-pressed={inverted === way} onClick={() => setTurned(way)}>{priceUnit(tokens, way)}</button>)}
                </div>
              )}
            </header>
            <RangePresets
              tickSpacing={tickSpacing} chosen={chosen ? chosen.preset : "whole"} chart={!!pool}
              onChoose={(preset) => setChosen({ range: presetRange(preset, tick, tickSpacing, inverted), preset })}
              aprOf={(preset) => aprOf(presetRange(preset, tick, tickSpacing, inverted))}
            />
            {pool && <PoolChart pool={pool} tokens={tokens} inverted={inverted} range={range} onRange={setRange} line={known?.line} />}
            <RangeFields tickSpacing={tickSpacing} tokens={tokens} inverted={inverted} range={range} onChange={setRange} />
            {outside
              ? <p className="note warning">The current price is outside this range. The position earns nothing until the price gets in.</p>
              : <p className="note">Your liquidity earns fees while the price is inside this range. A narrower one earns more with the same money, and stops sooner.</p>}
          </section>
        )}
        {reading.isError && <p className="note failure">The pool could not be read. <button type="button" className="quiet" onClick={() => reading.refetch()}>Try again</button></p>}
      </div>

      <aside className="pool-side">
        {tokens && pool && (
          <div className="period" role="group" aria-label="What to do">
            <button type="button" aria-pressed={!swapping} onClick={() => setSwapping(false)}>Add liquidity</button>
            <button type="button" aria-pressed={swapping} onClick={() => setSwapping(true)}>Swap</button>
          </div>
        )}
        {swapping && tokens ? <PoolSwap tokens={tokens} /> : (
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) void submit() }}>
            {!pool && <h2>{isNew ? "First deposit" : "Add liquidity"}</h2>}
            {tokens ? <DepositFields deposit={deposit} disabled={!!step} aside={<Slippage />} /> : <p className="note">Choose the two tokens of the pool to say how much of each you put in.</p>}
            {apr !== null && <p className="own-apr">Est. APR of your range <b>{formatPercent(apr)}</b></p>}
            {isConnected && chainId === DATA_CHAIN_ID
              ? <button className="action wide" disabled={!ready} aria-live="polite">{label}</button>
              : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
            {error && <p className="note failure" role="alert">{error}</p>}
            {liquidity > 0n && tokens && (
              <dl className="facts">
                {tokens.map((token, i) => amounts[i] > 0n && <Fact key={token.address} label={`You deposit ${token.symbol}`}>{formatAmount(amounts[i], token.decimals)}</Fact>)}
                {!outside && <Fact label="Your part of the liquidity in range">{formatPercent(Number(liquidity) / (Number(liquidity) + Number(pool?.liquidity ?? 0n)))}</Fact>}
              </dl>
            )}
            {apr !== null && <p className="note">Estimated from the fees of the last days, as if trading went on the same and the price stayed in range.</p>}
            {isNew && sqrtPriceX96 && tokens && base && quote && <p className="note">The pool opens at 1 {base.symbol} = {formatNumber(Number(startText.replace(",", ".")))} {quote.symbol}.</p>}
          </form>
        )}
      </aside>
      {after && <div className="pool-after">{after}</div>}
    </div>
  )
}
