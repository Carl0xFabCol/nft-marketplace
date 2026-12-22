"use client"

import { useState, type ReactNode } from "react"
import ConnectWallet from "@/components/ConnectWallet"
import { Carving, Emblem } from "@/components/ui/Emblem"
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

  return (
    <>
      <Carving />
      <Overview data={data} />
      {!STAKING_ADDRESS && <p className="note warning mb-6">The staking contract is not deployed on {chainLabel(DATA_CHAIN_ID)} yet. This is how the page will look.</p>}
      {isError && <p className="note failure mb-6">The staking contract could not be read. <button className="quiet" onClick={() => refetch()}>Try again</button></p>}

      <div className="triptych">
        <Bay emblem="temple" title="Staked" figure={user && market(user.staked)} unit="MARKET" loading={ready && !data && !!STAKING_ADDRESS}
          line={user && data && user.staked > 0n ? `${formatPercent(share(user.staked, data.totalStaked))} of all that is staked` : "Earning a part of every fee"}>
          <StakeForm data={data} ready={ready} step={stepOf("stake") ?? stepOf("unstake")} busy={!!running}
            onStake={(amount) => run("stake", "Checking your permissions…", () => actions.stake(amount, (step) => setRunning({ action: "stake", step })))}
            onUnstake={(amount) => run("unstake", "Confirm in your wallet", () => actions.unstake(amount))} />
          {failure("stake", "unstake")}
        </Bay>

        <Bay emblem="hourglass" title="Waiting" figure={user && market(user.waiting)} unit="MARKET" loading={ready && !data && !!STAKING_ADDRESS}
          line={user && user.waiting > 0n ? <ReadyAt time={user.readyAt} /> : "Nothing on its way out"}>
          <WithdrawButton user={user} busy={!!running} step={stepOf("withdraw")} onWithdraw={(amount) => run("withdraw", "Confirm in your wallet", () => actions.withdraw(amount))} />
          <p className="note">What you unstake waits here for {data ? days(data.lockDuration) : "7 days"} and earns nothing meanwhile. Unstaking more starts the wait again for all of it.</p>
          {failure("withdraw")}
        </Bay>

        <Bay emblem="coins" title="Rewards" figure={user && formatAmount(user.claimable, 18)} unit={<NativeSymbol />} loading={ready && !data && !!STAKING_ADDRESS}
          line={user && user.claimed > 0n ? <>{formatAmount(user.claimed, 18)} <NativeSymbol /> claimed before</> : "Yours to claim at any time"}>
          <button className="action wide" disabled={!user || user.claimable === 0n || !!running} onClick={() => run("claim", "Confirm in your wallet", actions.claim)}>{stepOf("claim") ?? "Claim rewards"}</button>
          <p className="note">Paid in <NativeSymbol />, not in MARKET. Claiming does not touch what you have staked.</p>
          {failure("claim")}
        </Bay>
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
    <header className="market-overview">
      <div>
        <h1>Staking</h1>
        <p>Stake MARKET and earn the fees of the marketplace</p>
      </div>
      <dl className="with-details">
        <div><dt>Staked by everyone</dt><dd>{data ? <>{market(data.totalStaked)}<small>{formatPercent(share(data.totalStaked, data.supply))} of all the MARKET there is</small></> : "—"}</dd></div>
        <div><dt>Fees on their way</dt><dd>{data ? <>{formatAmount(data.feesOnTheirWay, 18)} <NativeSymbol className="unit" /><small>For those staking now</small></> : "—"}</dd></div>
        <div><dt>Paid so far</dt><dd>{data ? <>{formatAmount(data.rewardPerToken * 1000n, 18)} <NativeSymbol className="unit" /><small>For each 1,000 MARKET staked since the start</small></> : "—"}</dd></div>
      </dl>
    </header>
  )
}

interface BayProps {
  emblem: "temple" | "hourglass" | "coins"
  title: string
  /** null without a wallet. */
  figure: string | null
  unit: ReactNode
  line: ReactNode
  loading: boolean
  children: ReactNode
}

function Bay({ emblem, title, figure, unit, line, loading, children }: BayProps) {
  return (
    <section>
      <div className="bay">
        <Emblem name={emblem} />
        <h2>{title}</h2>
        <p className="figure">{loading ? <Bone>0,000</Bone> : <>{figure ?? "—"}{figure !== null && <small>{unit}</small>}</>}</p>
        <p>{line}</p>
      </div>
      <div className="bay-foot">{children}</div>
    </section>
  )
}

interface StakeFormProps {
  data?: StakingState
  ready: boolean
  busy: boolean
  step: string | null
  onStake: (amount: bigint) => Promise<boolean>
  onUnstake: (amount: bigint) => Promise<boolean>
}

function StakeForm({ data, ready, busy, step, onStake, onUnstake }: StakeFormProps) {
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

  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="period" role="group" aria-label="What to do">
        <button type="button" className="flex-1" aria-pressed={!leaving} onClick={() => { setLeaving(false); setText("") }}>Stake</button>
        <button type="button" className="flex-1" aria-pressed={leaving} onClick={() => { setLeaving(true); setText("") }}>Unstake</button>
      </div>
      <label className="field min-h-[52px]!">
        <input className="text-lg font-medium" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of MARKET to ${leaving ? "unstake" : "stake"}`} value={text} disabled={busy} maxLength={40} onChange={(e) => setText(e.target.value)} />
        <span className="text-(--muted)">MARKET</span>
      </label>
      {available !== undefined && (
        <p className="note text-right">{leaving ? "Staked" : "Balance"} {market(available)} <button type="button" className="quiet ml-1" disabled={busy} onClick={() => setText(toField(available, 18))}>Max</button></p>
      )}
      {ready || !STAKING_ADDRESS
        ? <button className="action wide" disabled={busy || amount === 0n || tooMuch || tooLittle || !data}>{STAKING_ADDRESS ? label : "Not deployed yet"}</button>
        : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
    </form>
  )
}

function ReadyAt({ time }: { time: number }) {
  const now = useNow(30_000)
  if (now === null) return null
  return time <= now ? <>Ready to go back to your wallet</> : <>Ready on {new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</>
}

function WithdrawButton({ user, busy, step, onWithdraw }: { user: StakingState["user"] | null; busy: boolean; step: string | null; onWithdraw: (amount: bigint) => void }) {
  const now = useNow(30_000)
  const waiting = user ? user.waiting : 0n
  const left = user && now !== null ? user.readyAt - now : 0
  const locked = waiting > 0n && left > 0
  return (
    <button className="action wide" disabled={waiting === 0n || locked || busy} onClick={() => onWithdraw(waiting)}>
      {step ?? (locked ? `Ready in ${formatDuration(left)}` : "Withdraw")}
    </button>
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
          <p>The marketplace keeps a small part of each sale. It is shared out among those staking whenever somebody stakes, unstakes or claims.</p>
          <p className="amount">{data ? formatAmount(data.pendingFees, 18) : "—"} <NativeSymbol className="unit" /> <span>waiting</span></p>
          <button className="action secondary" disabled={!ready || !data || data.feesOnTheirWay === 0n || data.totalStaked === 0n || busy} onClick={onCollect}>{stepOf("collect") ?? "Share it out now"}</button>
          {data && !data.routed && <p className="note warning">The marketplace does not send its fees here yet.</p>}
        </article>
        <article>
          <h3>New collections</h3>
          <p>Launching a collection has a fixed price. The team sends it here from the launchpad.</p>
          <p className="amount">{data ? formatAmount(data.launchFees, 18) : "—"} <NativeSymbol className="unit" /> <span>in the launchpad</span></p>
          {data?.ownsLaunchpad && <button className="action secondary" disabled={!ready || data.launchFees === 0n || busy} onClick={onSend}>{stepOf("launch") ?? "Send it to the stakers"}</button>}
        </article>
        <article>
          <h3>The contract</h3>
          <p>Nobody can take what you stake, not even us. We can only change the smallest stake, and the wait between 1 and 30 days for those who unstake later.</p>
          <p className="links">
            {STAKING_ADDRESS && <a href={explorerAddressUrl(STAKING_ADDRESS, DATA_CHAIN_ID)} target="_blank" rel="noreferrer">Read it on Etherscan</a>}
            <a href={`${REPOSITORY_URL}/blob/main/docs/STAKING_AUDIT.md`} target="_blank" rel="noreferrer">Read its review</a>
          </p>
        </article>
      </div>
      {children}
    </section>
  )
}
