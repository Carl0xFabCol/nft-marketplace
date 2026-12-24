"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Fact } from "@/components/ui/Fact"
import { Modal } from "@/components/ui/Modal"
import { newDeadline, UNISWAP_KEY, useSendPosition, useSlippage, useSpending } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { isUserRejection } from "@/lib/userRejection"
import { UNISWAP } from "@/lib/uniswap/contracts"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount } from "@/lib/uniswap/format"
import { maxDeposit } from "@/lib/uniswap/math"
import { encodeDecrease, encodeIncrease, type Position } from "@/lib/uniswap/positions"
import { DepositFields } from "./DepositFields"
import { useDeposit, type Tokens } from "./useDeposit"

interface Props {
  position: Position
  tokens: Tokens
  action: "add" | "remove"
  onClose: () => void
}

/** Loaded with next/dynamic when it opens. */
export default function PositionDialog({ position, tokens, action, onClose }: Props) {
  const adding = action === "add"
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<string | null>(null)
  const queries = useQueryClient()

  const run = async (work: () => Promise<unknown>, failed: string) => {
    setError(null)
    try {
      await work()
      onClose()
    } catch (reason) {
      if (!isUserRejection(reason)) setError(await uniswapErrorMessage(reason, failed))
      // The price may be what changed.
      void queries.invalidateQueries({ queryKey: [UNISWAP_KEY] })
    } finally {
      setStep(null)
    }
  }
  const Form = adding ? AddForm : RemoveForm

  return (
    <Modal id="position" title={adding ? "Add liquidity" : "Remove liquidity"} onClose={onClose} headerClassName="pb-0!" panelClassName="w-[460px]">
      <div className="p-5 pt-3 grid gap-5">
        <Form position={position} tokens={tokens} step={step} setStep={setStep} run={run} />
        {error && <p className="note failure" role="alert">{error}</p>}
      </div>
    </Modal>
  )
}

interface FormProps {
  position: Position
  tokens: Tokens
  step: string | null
  setStep: (step: string) => void
  run: (work: () => Promise<unknown>, failed: string) => Promise<void>
}

function AddForm({ position, tokens, step, setStep, run }: FormProps) {
  const { address: owner } = useWallet()
  const [slippage] = useSlippage()
  const spend = useSpending()
  const send = useSendPosition()
  const { sqrtPriceX96 } = position.pool
  const deposit = useDeposit(tokens, sqrtPriceX96, position)
  const { liquidity, missing } = deposit

  const add = () => run(async () => {
    setStep("Checking your permissions…")
    const deadline = newDeadline()
    const most = maxDeposit(liquidity, sqrtPriceX96, position, slippage)
    const permit = await spend(UNISWAP.positionManager, tokens.map((token, i) => ({ token, amount: most[i] })), deadline, setStep)
    setStep("Confirm the deposit in your wallet")
    await send(
      encodeIncrease(position, { liquidity, sqrtPriceX96, slippageBps: slippage, deadline: BigInt(deadline), permit, owner: owner!, ethAvailable: deposit.ethAvailable }),
      { pending: "Adding liquidity…", done: "Liquidity added", failed: "The liquidity was not added" },
    )
  }, "The deposit could not be sent. Try again.")

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void add() }}>
      <DepositFields deposit={deposit} disabled={!!step} />
      <p className="note">It goes to the same price range. The fees you have not collected go towards the deposit.</p>
      <button className="action wide" disabled={!!step || liquidity === 0n || !!missing}>{step ?? (missing ? `Not enough ${missing.symbol}` : liquidity === 0n ? "Enter an amount" : "Add liquidity")}</button>
    </form>
  )
}

function RemoveForm({ position, tokens, step, setStep, run }: FormProps) {
  const [percent, setPercent] = useState(50)
  const [slippage] = useSlippage()
  const send = useSendPosition()

  const remove = () => run(async () => {
    setStep("Confirm in your wallet")
    await send(
      encodeDecrease(position, percent, slippage, BigInt(newDeadline())),
      { pending: "Removing liquidity…", done: percent === 100 ? "Position closed" : `Removed ${percent}% of the position`, failed: "The liquidity was not removed" },
    )
  }, "The liquidity could not be removed. Try again.")

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void remove() }}>
      <div className="grid gap-3">
        <div className="flex items-baseline justify-between"><span className="text-(--muted)">How much</span><b className="figure">{percent}%</b></div>
        <input type="range" min={1} max={100} value={percent} disabled={!!step} aria-label="Percentage to remove" onChange={(e) => setPercent(Number(e.target.value))} />
        <div className="choices">{[25, 50, 75, 100].map((choice) => <button key={choice} type="button" aria-pressed={percent === choice} disabled={!!step} onClick={() => setPercent(choice)}>{choice === 100 ? "All" : `${choice}%`}</button>)}</div>
      </div>
      <dl className="facts">
        {tokens.map((token, i) => <Fact key={token.address} label={`You receive ${token.symbol}`}>{formatAmount((position.amounts[i] * BigInt(percent)) / 100n + position.fees[i], token.decimals)}</Fact>)}
      </dl>
      <p className="note">Your fees come along with it.{percent === 100 && " The position is closed."}</p>
      <button className="action wide" disabled={!!step}>{step ?? (percent === 100 ? "Remove everything" : `Remove ${percent}%`)}</button>
    </form>
  )
}
