"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowUpRight } from "lucide-react"
import { getMarketContracts } from "@marketplace/contracts"
import { useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import ConnectWallet from "@/components/ConnectWallet"
import { Carving, TokenEmblem } from "@/components/ui/Emblem"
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

const NEXT_STEPS = [
  { href: "/staking", title: "Stake it", text: "Earn a part of every fee of the marketplace, in ETH." },
  { href: "/swap", title: "Swap it", text: "Change it for ETH or for any other token with a pool." },
  { href: "/pools/new", title: "Put it to work in a pool", text: "Deposit it next to ETH and earn from each swap." },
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

  return (
    <div className="airdrop">
      <Carving />
      <section>
        <div className="bay">
          <TokenEmblem token={{ symbol: "MARKET" }} />
          <h2>Today&apos;s share</h2>
          <p className="figure">{data ? formatAmount(data.amount, 18) : "100"}<small>MARKET</small></p>
          <p>{data && `${formatAmount(data.left, 18)} left to give away`}</p>
        </div>
        <div className="bay-foot">
          {isConnected && chainId === DATA_CHAIN_ID
            ? <button className="action wide" disabled={busy || !data || wait > 0 || empty} onClick={claim}>{busy ? "Confirm in your wallet" : empty ? "All given away" : wait > 0 ? `Next one in ${formatDuration(wait)}` : "Claim MARKET"}</button>
            : <div className="connect-wide"><ConnectWallet textMsg="Connect wallet" /></div>}
          <p className="note">One claim per wallet every 24 hours. It only costs the gas: if you have no test ETH, the <HoverLink className="text-(--accent) underline underline-offset-3" href="/faucet">faucet</HoverLink> gives you some.</p>
          {error && <p className="note failure" role="alert">{error}</p>}
        </div>
      </section>
      <section>
        <h2>What to do with it</h2>
        {NEXT_STEPS.map(({ href, title, text }) => (
          <HoverLink key={href} href={href}><h3>{title} <ArrowUpRight size={18} /></h3><p>{text}</p></HoverLink>
        ))}
      </section>
    </div>
  )
}
