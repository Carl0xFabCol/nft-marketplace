"use client"

import { useState } from "react"
import { formatEther, parseEther, type Address } from "viem"
import { useBalance, useReadContracts, useSendTransaction, useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { useWallet } from "@/hooks/useWallet"
import { Check, Copy, Droplets, ExternalLink, HandCoins } from "lucide-react"
import { FaucetABI } from "@/lib/abi"
import { explorerAddressUrl, nativeCurrency } from "@/lib/chains"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"
import { formatCooldown, msUntilClaim } from "@/lib/faucet"
import { waitForTxConfirmation } from "@/lib/tx"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import { useNow } from "@/hooks/useNow"
import { useTx } from "@/app/context/TxContext"

const CLAIM_AMOUNT = parseEther("0.1")

type Busy = "idle" | "claim" | "fund"

interface Props {
  faucet: Address
  chainId: number
}

export function FaucetPanel({ faucet, chainId }: Props) {
  const symbol = nativeCurrency(chainId).symbol
  const { address, isConnected } = useWallet()
  const publicClient = useChainReader({ chainId })
  const guardWrite = useWriteGuard(chainId)
  const { writeContractAsync } = useWriteContract()
  const { sendTransactionAsync } = useSendTransaction()
  const { addTx, updateTx, removeTx } = useTx()
  const now = useNow(30_000)

  const [busy, setBusy] = useState<Busy>("idle")
  const [fundAmount, setFundAmount] = useState("0.5")
  const [message, setMessage] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(faucet)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard blocked (permissions / insecure context): the address stays selectable.
    }
  }

  const { data: faucetBalance, refetch: refetchBalance } = useBalance({ address: faucet, chainId, query: { refetchInterval: 30_000 } })
  const { data: reads, refetch: refetchWallet } = useReadContracts({
    contracts: address
      ? [
          { address: faucet, abi: FaucetABI, functionName: "nextClaimAt", args: [address], chainId },
          { address: faucet, abi: FaucetABI, functionName: "totalClaimed", args: [address], chainId },
        ]
      : [],
    query: { enabled: !!address },
  })

  const nextClaimAt = reads?.[0]?.result as bigint | undefined
  const totalClaimed = reads?.[1]?.result as bigint | undefined
  const waitMs = msUntilClaim(nextClaimAt, now)
  const isEmpty = faucetBalance !== undefined && faucetBalance.value < CLAIM_AMOUNT
  const canClaim = isConnected && waitMs === 0 && !isEmpty && busy === "idle"

  let parsedFund: bigint | null = null
  try {
    parsedFund = fundAmount.trim() ? parseEther(fundAmount.trim()) : null
  } catch {
    parsedFund = null
  }
  const canFund = isConnected && parsedFund !== null && parsedFund > BigInt(0) && busy === "idle"

  async function run(kind: Exclude<Busy, "idle">, send: () => Promise<`0x${string}`>, labels: { pending: string; done: string; failed: string }) {
    setMessage(null)
    setBusy(kind)
    let hash: `0x${string}` | undefined
    try {
      guardWrite()
      hash = await send()
      addTx({ hash, status: "loading", label: labels.pending })
      await waitForTxConfirmation(publicClient, hash)
      updateTx(hash, { status: "success", label: labels.done })
      setTimeout(() => removeTx(hash!), 5000)
      await Promise.all([refetchBalance(), refetchWallet()])
    } catch (e) {
      const text = contractErrorMessage(e, labels.failed)
      if (hash) {
        updateTx(hash, { status: "error", label: text })
        setTimeout(() => removeTx(hash!), 6000)
      }
      if (!isUserRejection(e)) setMessage(text)
    } finally {
      setBusy("idle")
    }
  }

  const claim = () =>
    run("claim", () => writeContractAsync({ address: faucet, abi: FaucetABI, functionName: "claim", chainId }), {
      pending: "Claiming from faucet...",
      done: `Claimed 0.1 ${symbol}!`,
      failed: "Claim failed.",
    })

  const fund = () =>
    parsedFund &&
    run("fund", () => sendTransactionAsync({ to: faucet, value: parsedFund, chainId }), {
      pending: "Funding faucet...",
      done: "Thanks for funding the faucet!",
      failed: "Funding failed.",
    })

  let claimLabel = `Claim 0.1 ${symbol}`
  if (!isConnected) claimLabel = "Connect a wallet to claim"
  else if (busy === "claim") claimLabel = "Claiming..."
  else if (isEmpty) claimLabel = "Faucet is empty"
  else if (waitMs !== null && waitMs > 0) claimLabel = `Next claim in ${formatCooldown(waitMs)}`

  return (
    <div className="grid gap-12 md:grid-cols-2">
      <section className="border-t-6 border-(--stone) pt-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Droplets className="w-5 h-5 text-(--accent)" />
          <h2 className="text-2xl">Claim test {symbol}</h2>
        </div>
        <p className="text-sm text-(--muted)">
          Every wallet can claim 0.1 {symbol} once every 7 days. That covers several mints, listings and bids on the demo collection.
        </p>

        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border border-(--text)/10 p-3">
            <dt className="text-xs text-(--muted)">Faucet balance</dt>
            <dd className="font-bold tabular-nums">{faucetBalance ? `${Number(formatEther(faucetBalance.value)).toFixed(4)} ${symbol}` : "…"}</dd>
          </div>
          <div className="rounded-lg border border-(--text)/10 p-3">
            <dt className="text-xs text-(--muted)">You claimed</dt>
            <dd className="font-bold tabular-nums">{isConnected ? (totalClaimed !== undefined ? `${formatEther(totalClaimed)} ${symbol}` : "…") : "-"}</dd>
          </div>
        </dl>

        <button
          onClick={claim}
          disabled={!canClaim}
          className={`rounded py-2 px-6 border border-(--accent) transition-all ${canClaim ? "bg-(--accent) text-(--bg-secondary) hover:opacity-90" : "opacity-40 cursor-default"}`}
        >
          {claimLabel}
        </button>
      </section>

      <section className="border-t-6 border-(--stone) pt-6 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <HandCoins className="w-5 h-5 text-(--accent)" />
          <h2 className="text-2xl">Refill the faucet</h2>
        </div>
        <p className="text-sm text-(--muted)">Anyone can top it up: send {symbol} from here, or transfer it from any wallet to the faucet address.</p>

        <div className="rounded-lg border border-(--text)/10 p-3 flex flex-col gap-1">
          <span className="text-xs text-(--muted)">Faucet address (Sepolia)</span>
          <div className="flex items-center gap-2">
            <code className="text-xs sm:text-sm break-all select-all grow">{faucet}</code>
            <button
              type="button"
              onClick={copyAddress}
              title="Copy address"
              aria-label="Copy faucet address"
              className="bg-transparent! text-(--text)! hover:opacity-75! shrink-0"
            >
              {copied ? <Check className="w-4 h-4 text-[#44ef44]" /> : <Copy className="w-4 h-4" />}
            </button>
            <a href={explorerAddressUrl(faucet, chainId)} target="_blank" rel="noreferrer" title="View on Etherscan" aria-label="View faucet on Etherscan" className="hover:opacity-75 shrink-0">
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        <label className="flex items-center gap-2 rounded border border-(--text)/20 px-3 py-2">
          <input
            type="text"
            inputMode="decimal"
            value={fundAmount}
            onChange={(e) => setFundAmount(e.target.value)}
            className="bg-transparent! w-full tabular-nums"
            aria-label={`Amount in ${symbol}`}
          />
          <span className="text-sm text-(--muted)">{symbol}</span>
        </label>

        <button
          onClick={fund}
          disabled={!canFund}
          className={`rounded py-2 px-6 border border-(--accent) transition-all ${canFund ? "hover:bg-(--accent) hover:text-(--bg-secondary)" : "opacity-40 cursor-default"}`}
        >
          {busy === "fund" ? "Sending..." : isConnected ? "Send to faucet" : "Connect a wallet to fund"}
        </button>
      </section>

      {message && <p className="md:col-span-2 text-sm text-red-400">{message}</p>}
    </div>
  )
}
