"use client"

import { useState, type CSSProperties } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowRight, ArrowUpRight } from "lucide-react"
import { getMarketContracts } from "@marketplace/contracts"
import { useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import ConnectWallet from "@/components/ConnectWallet"
import { Carving, Emblem, PairMark, TokenEmblem, TokenMark } from "@/components/ui/Emblem"
import { Fact } from "@/components/ui/Fact"
import { HoverLink } from "@/components/ui/HoverLink"
import { useNow } from "@/hooks/useNow"
import { useTransaction } from "@/hooks/useTransaction"
import { useWallet } from "@/hooks/useWallet"
import { MarketAirdropABI, MarketTokenABI } from "@/lib/abi"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"
import { formatDuration } from "@/lib/dates"
import { formatAmount } from "@/lib/uniswap/format"

const market = getMarketContracts(DATA_CHAIN_ID)

const DAY_MS = 86_400_000
const TOKEN = { symbol: "MARKET" }

const NEXT_STEPS = [
  { href: "/staking", title: "Stake it", text: "Earn a part of every fee of the marketplace, in ETH.", art: <Emblem name="temple" /> },
  { href: "/swap", title: "Swap it", text: "Change it for ETH or for any other token with a pool.", art: <><TokenMark token={TOKEN} /><ArrowRight size={20} /><TokenMark token={{ symbol: "ETH" }} /></> },
  { href: "/pools/new", title: "Put it to work", text: "Deposit it in a pool next to ETH and earn from each swap.", art: <PairMark tokens={[TOKEN, { symbol: "ETH" }]} /> },
]

export function AirdropPanel() {
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const { address: user, isConnected, chainId } = useWallet()
  const { writeContractAsync } = useWriteContract()
  const transact = useTransaction()
  const now = useNow(30_000)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data } = useQuery({
    queryKey: ["airdrop", user],
    enabled: !!client && !!market,
    queryFn: async () => {
      const [amount, left, nextClaimAt] = await Promise.all([
        client!.readContract({ address: market!.airdrop, abi: MarketAirdropABI, functionName: "CLAIM_AMOUNT" }),
        client!.readContract({ address: market!.token, abi: MarketTokenABI, functionName: "balanceOf", args: [market!.airdrop] }),
        user ? client!.readContract({ address: market!.airdrop, abi: MarketAirdropABI, functionName: "nextClaimAt", args: [user] }) : null,
      ])
      return { amount, left, readyAt: nextClaimAt === null ? null : Number(nextClaimAt) * 1000 }
    },
  })
  const wait = data?.readyAt != null && now !== null ? Math.max(0, data.readyAt - now) : 0
  const empty = !!data && data.left < data.amount

  const claim = async () => {
    setError(null)
    setBusy(true)
    try {
      await transact(
        () => writeContractAsync({ address: market!.airdrop, abi: MarketAirdropABI, functionName: "claim", chainId: DATA_CHAIN_ID }),
        { pending: "Claiming MARKET…", done: "MARKET claimed", failed: "Nothing was claimed" },
      )
    } catch (reason) {
      if (!isUserRejection(reason)) setError(contractErrorMessage(reason, "The claim could not be sent. Try again."))
    } finally {
      setBusy(false)
    }
  }

  const taken = wait > 0

  return (
    <>
      <Carving />
      <section className="dole">
        <div>
          <h1>Airdrop</h1>
          <p>Free MARKET to try everything here. Come back for more every day.</p>
          <p className="figure">{data ? formatAmount(data.amount, 18) : "100"} <small>MARKET</small></p>
          {isConnected && chainId === DATA_CHAIN_ID
            ? <button className="action wide" disabled={busy || !data || taken || empty} onClick={claim}>{busy ? "Confirm in your wallet" : empty ? "All given away" : taken ? `Next one in ${formatDuration(wait)}` : "Claim MARKET"}</button>
            : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
          {error && <p className="note failure" role="alert">{error}</p>}
          <dl className="facts">
            <Fact label="How often">Every 24 hours</Fact>
            <Fact label="Left to give away">{data ? `${formatAmount(data.left, 18)} MARKET` : "—"}</Fact>
            <Fact label="You pay">Only the gas</Fact>
          </dl>
          <p className="note">No test ETH for the gas? The <HoverLink className="text-(--accent) underline underline-offset-3" href="/faucet">faucet</HoverLink> gives you some.</p>
        </div>
        {/* The ring fills up during the day, until the next coin is ready. */}
        <div className="niche" data-busy={busy || undefined} data-taken={taken || undefined} style={{ "--done": taken ? 1 - Math.min(1, wait / DAY_MS) : 1 } as CSSProperties} aria-hidden>
          <span><TokenEmblem token={TOKEN} /></span>
        </div>
      </section>
      <section className="uses">
        <h2>What to do with it</h2>
        <div>
          {NEXT_STEPS.map(({ href, title, text, art }) => (
            <HoverLink key={href} href={href}><span aria-hidden>{art}</span><h3>{title} <ArrowUpRight size={18} /></h3><p>{text}</p></HoverLink>
          ))}
        </div>
      </section>
    </>
  )
}
