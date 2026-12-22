"use client"

import { useState } from "react"
import { useNftStats } from "@/hooks/useMarketplaceReads"
import { useMint } from "@/hooks/useMintActions"
import { explorerTxUrl, nativeCurrency } from "@/lib/chains"
import { motion, AnimatePresence } from "framer-motion"
import { useBalance, useAccount } from "wagmi"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatEther } from "viem"
import ConnectWallet from "./ConnectWallet"
import { Bone } from "@/components/ui/Skeleton"
import { useTx } from "@/app/context/TxContext"
import { waitForTxConfirmation } from "@/lib/tx"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"
import { formatDuration } from "@/lib/dates"
import { useNow } from "@/hooks/useNow"

const numberFmt = new Intl.NumberFormat("en-US")

/** Minted vs. max supply, with a progress bar when the supply is capped. */
function SupplyProgress({ minted, max }: { minted: bigint | undefined; max: bigint | undefined }) {
  if (minted === undefined || max === undefined) {
    return (
      <div className="w-full flex flex-col gap-1" aria-hidden>
        <div className="flex justify-between text-[12px]"><Bone>000 / 0,000 minted</Bone><Bone>00%</Bone></div>
        <div className="h-1.5 w-full rounded-full bone-box" />
      </div>
    )
  }
  const capped = max > BigInt(0)
  // Basis points keep bigint math exact before converting to a CSS width.
  const pct = capped ? Number((minted * BigInt(10_000)) / max) / 100 : 0
  return (
    <div className="w-full flex flex-col gap-1">
      <div className="flex justify-between text-[12px] text-(--muted)">
        <span>
          <span className="text-(--foreground) font-medium">{numberFmt.format(minted)}</span>
          {capped ? ` / ${numberFmt.format(max)} minted` : " minted"}
        </span>
        <span>{capped ? `${pct.toFixed(pct > 0 && pct < 1 ? 2 : 0)}%` : "Unlimited supply"}</span>
      </div>
      {capped && (
        <div className="h-1.5 w-full rounded-full bg-(--accent)/15 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Minted supply">
          <div className="h-full rounded-full bg-(--accent) transition-[width] duration-500" style={{ width: `${Math.min(pct, 100)}%` }} />
        </div>
      )}
    </div>
  )
}

/** Mint deadline: countdown, ended date, or open-ended. `mintEndsAt` is epoch seconds (0 = no deadline). */
function MintWindow({ mintEndsAt }: { mintEndsAt: bigint | undefined }) {
  const now = useNow(30_000)
  if (mintEndsAt === undefined || now === null) return <Bone className="text-[12px]">Mint open, no end date</Bone>
  if (mintEndsAt === BigInt(0)) {
    return <span className="text-[12px] text-(--muted)">Mint open, no end date</span>
  }
  const endsMs = Number(mintEndsAt) * 1000
  const date = new Date(endsMs).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
  if (endsMs <= now) {
    return <span className="text-[12px] text-(--muted)">Mint ended {date}</span>
  }
  return (
    <span className="text-[12px] text-(--muted)" title={`Mint closes ${date}`}>
      Mint ends in <span className="text-(--foreground) font-medium">{formatDuration(endsMs - now)}</span>
    </span>
  )
}

interface props {
  contractAddress: string
  name: string
}

export function MintForm({ contractAddress, name }: props) {
  const [amount, setAmount] = useState(1)
  const [status, setStatus] = useState<"idle" | "waiting" | "loading" | "success" | "error">("idle")
  const [txHash, setTxHash] = useState<string | null>(null)

  // Launchpad collections live on the data chain, never the wallet's chain.
  const chainId = DATA_CHAIN_ID
  const { mintPrice, maxSupply, totalSupply, mintEndsAt, isMintActive, refetchTotalSupply } = useNftStats(contractAddress as `0x${string}`, chainId)
  const { mint, publicClient } = useMint(chainId)
  const { addTx, updateTx, removeTx } = useTx()
  const { address } = useAccount()
  const nativeSymbol = nativeCurrency(chainId).symbol

  const price = mintPrice ?? BigInt(0)
  const remaining = maxSupply && maxSupply > BigInt(0) ? maxSupply - (totalSupply ?? BigInt(0)) : undefined
  const soldOut = remaining !== undefined && remaining <= BigInt(0)
  const mintEnded = isMintActive === false

  const { refetch: refetchBalance } = useBalance({
    address,
    query: {
      enabled: !!address,
    },
  })

  // Derived validation — no effect needed, so the error can never go stale.
  const error = amount < 1 || amount > 500 ? "Mint amount must be > 0 & < 500" : remaining !== undefined && BigInt(amount) > remaining ? `Only ${remaining.toString()} left to mint` : null

  const getBtnMsg = () => {
    if (status == "idle") {
      return "Mint"
    } else if (status == "waiting") {
      return "Waiting signature..."
    } else if (status == "loading") {
      return "Minting..."
    } else if (status == "success") {
      return "Minted!"
    } else if (status == "error") {
      return "Mint failed!"
    }
  }

  const handleMint = async () => {
    if (error || mintEnded || soldOut) return

    let hash: `0x${string}` | undefined
    try {
      setStatus("waiting")

      hash = await mint(amount, contractAddress as `0x${string}`, address as `0x${string}`, price * BigInt(amount))
      setTxHash(hash)
      addTx({ hash, status: "loading", label: "Minting NFT..." })

      setStatus("loading")

      await waitForTxConfirmation(publicClient, hash)
      refetchBalance()

      updateTx(hash, { status: "success", label: "Minted!" })
      setStatus("success")
      refetchTotalSupply()

      setTimeout(() => removeTx(hash!), 5000)
      setTimeout(() => {
        setStatus("idle")
        setTxHash(null)
      }, 3500)
    } catch (e) {
      if (hash) {
        updateTx(hash, { status: "error", label: contractErrorMessage(e, "Mint failed.") })
        setTimeout(() => removeTx(hash!), 6000)
      }
      if (isUserRejection(e)) {
        setStatus("idle")
      } else {
        setStatus("error")
        if (!hash) alert(contractErrorMessage(e, "Mint failed."))
      }
    }
  }

  const cost = formatEther(price * BigInt(amount))

  return (
    <div className="mint-form flex flex-col items-center gap-3 relative justify-between">
      <SupplyProgress minted={totalSupply} max={maxSupply} />
      <MintWindow mintEndsAt={mintEndsAt} />
      <div className="flex w-full rounded overflow-hidden">
        <button
          onClick={() => {
            if (amount > 1) setAmount(amount - 1)
          }}
          className="flex-1 "
        >
          -
        </button>
        <input type="number" aria-label={`Quantity to mint from ${name}`} min={1} max={5} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="border-none px-2 bg-(--accent)/30! text-center flex-2" />
        <button
          onClick={() => {
            if (amount < 5) setAmount(amount + 1)
          }}
          className="flex-1 "
        >
          +
        </button>
      </div>
      <span className="text-[12px] text-(--muted)">
        Cost:{" "}
        <span className="text-(--foreground) font-medium">
          {cost} {nativeSymbol}
        </span>
      </span>

      {mintEnded && <p className="text-red-400 text-sm">Minting has ended.</p>}
      {soldOut && <p className="text-red-400 text-sm">Sold out.</p>}

      {(address && (
        <button
          onClick={handleMint}
          disabled={status === "loading" || !!error || mintEnded || soldOut}
          className="px-2 py-1 
   font-semibold
  w-full rounded  "
        >
          {getBtnMsg()}
        </button>
      )) || <ConnectWallet textMsg="Connect wallet" />}

      {error && <p className="text-red-400 text-sm">{error}</p>}

      <AnimatePresence>
        {txHash && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }} className="absolute bottom-[-50%]">
            <div className="absolute w-full h-full rounded bg-(--accent) opacity-20 -z-10"></div>
            <div className=" flex flex-row gap-2 items-center  rounded p-2">
              {(status == "loading" || status === "waiting") && (
                <svg className="w-4 h-4 animate-spin text-(--accent)" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" strokeDasharray="28 56" strokeLinecap="round" />
                </svg>
              )}
              {status == "success" && (
                <svg className="w-4 h-4 text-green-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9 12l2 2 4-4" />
                </svg>
              )}
              {status == "error" && (
                <svg className="w-4 h-4 text-red-500" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" className="opacity-75" />

                  <path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="opacity-75" />
                </svg>
              )}

              <a target="_blank" href={explorerTxUrl(txHash as string)} className=" hover:opacity-80">
                <span>Tx: </span>
                <span>
                  {txHash?.slice(0, 6)}...{txHash?.slice(-4)}
                </span>
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Same rows as MintForm, before the collection is known. */
export function MintFormSkeleton() {
  return (
    <div className="mint-form flex flex-col items-center gap-3">
      <SupplyProgress minted={undefined} max={undefined} />
      <MintWindow mintEndsAt={undefined} />
      <div className="bone-box w-full h-[34px] rounded-xl" />
      <Bone className="text-[12px]">Cost: 0.000 ETH</Bone>
      <div className="bone-box w-full h-10 rounded-xl" />
    </div>
  )
}
