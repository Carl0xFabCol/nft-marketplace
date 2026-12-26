"use client"

import { useState, type ReactNode } from "react"
import ConnectWallet from "@/components/ConnectWallet"
import { AmountSlab } from "@/components/swap/AmountSlab"
import { TokenEmblem } from "@/components/ui/Emblem"
import { Fact } from "@/components/ui/Fact"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { Bone } from "@/components/ui/Skeleton"
import { STAKING_ADDRESS, useStaking, useStakingActions, type StakingState } from "@/hooks/useStaking"
import { useNow } from "@/hooks/useNow"
import { useWallet } from "@/hooks/useWallet"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { explorerAddressUrl } from "@/lib/chains"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"
import { formatDuration } from "@/lib/dates"
import { REPOSITORY_URL } from "@/lib/site"
import { formatAmount, formatNumber, formatPercent, parseAmount, toField } from "@/lib/uniswap/format"
import { MARKET, NATIVE, type Token } from "@/lib/uniswap/tokens"

const TOKEN: Token = MARKET ?? { ...NATIVE, symbol: "MARKET", name: "Market" }

const market = (amount: bigint) => formatAmount(amount, 18)
const share = (part: bigint, whole: bigint) => (whole > 0n ? Number((part * 1_000_000n) / whole) / 1_000_000 : 0)
const days = (seconds: bigint) => `${formatNumber(Number(seconds) / 86_400)} days`

type Action = "stake" | "unstake" | "withdraw" | "claim" | "collect" | "launch"

export function StakingPanel() {
  const { data, isError, refetch } = useStaking()
  const { isConnected, chainId } = useWallet()
  const actions = useStakingActions()
  const [running, setRunning] = useState<{ action: Action; step: string } | null>(null)
  const [error, setError] = useState<{ action: Action; text: string } | null>(null)
  const ready = isConnected && chainId === DATA_CHAIN_ID

  const run = async (action: Action, step: string, work: () => Promise<unknown>) => {
    setError(null)
    setRunning({ action, step })
    try {
      await work()
      return true
    } catch (reason) {
      if (!isUserRejection(reason)) setError({ action, text: contractErrorMessage(reason, "The transaction could not be sent. Try again.") })
      return false
    } finally {
      setRunning(null)
    }
  }
  const failure = (...names: Action[]) => error && names.includes(error.action) && <p className="note failure" role="alert">{error.text}</p>
  const stepOf = (action: Action) => (running?.action === action ? running.step : null)
  const user = data?.user || null

  const loading = ready && !data && !!STAKING_ADDRESS

  return (
    <>
      <Overview data={data} />
      {!STAKING_ADDRESS && <p className="note warning mt-6">The staking contract is not deployed on {chainLabel(DATA_CHAIN_ID)} yet. This is how the page will look.</p>}
      {isError && <p className="note failure mt-6">The staking contract could not be read. <button className="quiet" onClick={() => refetch()}>Try again</button></p>}

      <div className="swap-grid stake">
        <StakeForm data={data} ready={ready} step={stepOf("stake") ?? stepOf("unstake")} busy={!!running}
          onStake={(amount) => run("stake", "Checking your permissions…", () => actions.stake(amount, (step) => setRunning({ action: "stake", step })))}
          onUnstake={(amount) => run("unstake", "Confirm in your wallet", () => actions.unstake(amount))}>
          {failure("stake", "unstake")}
        </StakeForm>

        <div className="my-stake">
          <section className="earned">
            <div>
              <h2>Your rewards</h2>
              <p className="figure">{loading ? <Bone>0.0000</Bone> : <>{user ? formatAmount(user.claimable, 18) : "—"} <small><NativeSymbol /></small></>}</p>
              <p className="note">{user && user.claimed > 0n ? <>{formatAmount(user.claimed, 18)} <NativeSymbol /> claimed before</> : "They grow by the second. Claim them at any time: what you have staked stays in place."}</p>
              <button className="action" disabled={!user || user.claimable === 0n || !!running} onClick={() => run("claim", "Confirm in your wallet", actions.claim)}>{stepOf("claim") ?? "Claim rewards"}</button>
              {failure("claim")}
            </div>
            <span className="niche" aria-hidden><TokenEmblem token={NATIVE} /></span>
          </section>

          <section className="slab">
            <header><h2>Staked</h2></header>
            <p className="figure">{loading ? <Bone>0,000</Bone> : user ? market(user.staked) : "—"}</p>
            <Meter part={user && data ? share(user.staked, data.totalStaked) : 0} />
            <p className="note">{user && data && user.staked > 0n ? `${formatPercent(share(user.staked, data.totalStaked))} of all that is staked` : "Your part of all that is staked"}</p>
          </section>
          <Waiting data={data} loading={loading} busy={!!running} step={stepOf("withdraw")} onWithdraw={(amount) => run("withdraw", "Confirm in your wallet", () => actions.withdraw(amount))}>
            {failure("withdraw")}
          </Waiting>
        </div>
      </div>

      <Sources data={data} ready={ready} busy={!!running} stepOf={stepOf}
        onCollect={() => run("collect", "Confirm in your wallet", actions.collect)} onSend={() => run("launch", "Confirm in your wallet", actions.sendLaunchFees)}>
        {failure("collect", "launch")}
      </Sources>
    </>
  )
}

function Overview({ data }: { data?: StakingState }) {
  return (
    <header className="market-overview figures">
      <div>
        <h1>Staking</h1>
        <p>Stake MARKET and earn the fees of the marketplace</p>
      </div>
      <dl>
        <div><dt>Staked by everyone</dt><dd>{data ? market(data.totalStaked) : "—"}<small>{data ? `${formatPercent(share(data.totalStaked, data.supply))} of all the MARKET there is` : "MARKET"}</small></dd></div>
        <div><dt>Fees on their way</dt><dd>{data ? <>{formatAmount(data.feesOnTheirWay, 18)} <NativeSymbol className="unit" /></> : "—"}<small>Shared out over 7 days</small></dd></div>
        <div><dt>Paid so far</dt><dd>{data ? <>{formatAmount(data.rewardPerToken * 1000n, 18)} <NativeSymbol className="unit" /></> : "—"}<small>For each 1,000 MARKET staked</small></dd></div>
      </dl>
    </header>
  )
}

/** How much of something there is, from 0 to 1. The text next to it says the same. */
function Meter({ part }: { part: number }) {
  return <span className="meter" aria-hidden><i style={{ width: `${Math.min(1, Math.max(0, part)) * 100}%` }} /></span>
}

interface StakeFormProps {
  data?: StakingState
  ready: boolean
  busy: boolean
  step: string | null
  onStake: (amount: bigint) => Promise<boolean>
  onUnstake: (amount: bigint) => Promise<boolean>
  children: ReactNode
}

function StakeForm({ data, ready, busy, step, onStake, onUnstake, children }: StakeFormProps) {
  const [leaving, setLeaving] = useState(false)
  const [text, setText] = useState("")
  const available = data?.user ? (leaving ? data.user.staked : data.user.balance) : undefined
  const amount = parseAmount(text, 18) ?? 0n
  const tooMuch = available !== undefined && amount > available
  const tooLittle = !leaving && !!data && amount > 0n && amount < data.minimum

  let label = leaving ? "Unstake" : "Stake"
  if (step) label = step
  else if (amount === 0n) label = "Enter an amount"
  else if (tooMuch) label = leaving ? "More than you have staked" : "Not enough MARKET"
  else if (tooLittle) label = `At least ${market(data.minimum)} MARKET`

  const submit = async () => {
    if (await (leaving ? onUnstake : onStake)(amount)) setText("")
  }

  const choose = (next: boolean) => {
    setLeaving(next)
    setText("")
  }
  // What the part of the fees would be with this amount in, or out.
  const change = tooMuch ? 0n : leaving ? -amount : amount
  const after = data?.user ? share(data.user.staked + change, data.totalStaked + change) : null

  return (
    <form className="swap-form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="period stake-tabs" role="group" aria-label="What to do">
        <button type="button" aria-pressed={!leaving} disabled={busy} onClick={() => choose(false)}>Stake</button>
        <button type="button" aria-pressed={leaving} disabled={busy} onClick={() => choose(true)}>Unstake</button>
      </div>
      <AmountSlab title={leaving ? "You unstake" : "You stake"} token={TOKEN} balance={available} held={leaving ? "Staked" : "Balance"} disabled={busy}
        onPart={(percent) => available !== undefined && setText(toField((available * BigInt(percent)) / 100n, 18))}>
        <input className="figure" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of MARKET to ${leaving ? "unstake" : "stake"}`} value={text} maxLength={40} onChange={(e) => setText(e.target.value)} />
      </AmountSlab>
      {ready || !STAKING_ADDRESS
        ? <button className="action wide" disabled={busy || amount === 0n || tooMuch || tooLittle || !data}>{STAKING_ADDRESS ? label : "Not deployed yet"}</button>
        : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
      {children}
      <dl className="facts stake-facts">
        <Fact label={amount > 0n ? "Your part of the fees, after this" : "Your part of the fees"}>{after === null ? "—" : formatPercent(after)}</Fact>
        <Fact label="Paid in"><NativeSymbol /></Fact>
        <Fact label="Wait after unstaking">{data ? days(data.lockDuration) : "7 days"}</Fact>
      </dl>
      {leaving && <p className="note">While it waits it earns nothing. Unstaking more starts the wait again for all of it.</p>}
    </form>
  )
}

interface WaitingProps {
  data?: StakingState
  loading: boolean
  busy: boolean
  step: string | null
  onWithdraw: (amount: bigint) => void
  children: ReactNode
}

/** What was unstaked, until it can go back to the wallet. */
function Waiting({ data, loading, busy, step, onWithdraw, children }: WaitingProps) {
  const now = useNow(30_000)
  const user = data?.user || null
  const waiting = user ? user.waiting : 0n
  const left = user && waiting > 0n && now !== null ? Math.max(0, user.readyAt - now) : 0
  return (
    <section className="slab">
      <header><h2>Waiting</h2></header>
      <p className="figure">{loading ? <Bone>0,000</Bone> : user ? market(waiting) : "—"}</p>
      <Meter part={data && waiting > 0n && now !== null ? 1 - left / (Number(data.lockDuration) * 1000) : 0} />
      <p className="note">{waiting === 0n ? "Nothing on its way out" : left > 0 ? `Ready in ${formatDuration(left)}` : "Ready to go back to your wallet"}</p>
      {waiting > 0n && <button className="action secondary" disabled={left > 0 || now === null || busy} onClick={() => onWithdraw(waiting)}>{step ?? "Withdraw"}</button>}
      {children}
    </section>
  )
}

interface SourcesProps {
  data?: StakingState
  ready: boolean
  busy: boolean
  stepOf: (action: Action) => string | null
  onCollect: () => void
  onSend: () => void
  children: ReactNode
}

/** Where the rewards come from, and what is still waiting there. */
function Sources({ data, ready, busy, stepOf, onCollect, onSend, children }: SourcesProps) {
  return (
    <section className="sources">
      <h2>Where the rewards come from</h2>
      <div>
        <article>
          <h3>Sales and accepted bids</h3>
          <p className="figure">{data ? formatAmount(data.pendingFees, 18) : "—"} <small><NativeSymbol /> waiting</small></p>
          <p>The marketplace keeps a small part of each sale. It comes in whenever somebody stakes, unstakes or claims, and is then shared out over 7 days among those staking at each moment.</p>
          {data && !data.routed && <p className="note warning">The marketplace does not send its fees here yet.</p>}
          <button className="action secondary" disabled={!ready || !data || data.pendingFees === 0n || data.totalStaked === 0n || busy} onClick={onCollect}>{stepOf("collect") ?? "Bring it in now"}</button>
        </article>
        <article>
          <h3>New collections</h3>
          <p className="figure">{data ? formatAmount(data.launchFees, 18) : "—"} <small><NativeSymbol /> in the launchpad</small></p>
          <p>Launching a collection has a fixed price. The team sends it here from the launchpad, and it is shared out in the same way.</p>
          {data?.ownsLaunchpad && <button className="action secondary" disabled={!ready || data.launchFees === 0n || busy} onClick={onSend}>{stepOf("launch") ?? "Send it to the stakers"}</button>}
        </article>
        <article>
          <h3>Only you can move your stake</h3>
          <p>Nobody can take what you stake, not even us. We can only change the smallest stake, and the wait between 1 and 30 days for those who unstake later.</p>
          <p className="links">
            {STAKING_ADDRESS && <a href={explorerAddressUrl(STAKING_ADDRESS, DATA_CHAIN_ID)} target="_blank" rel="noreferrer">Read the contract</a>}
            <a href={`${REPOSITORY_URL}/blob/main/docs/STAKING_AUDIT.md`} target="_blank" rel="noreferrer">Read its review</a>
          </p>
        </article>
      </div>
      {children}
    </section>
  )
}
