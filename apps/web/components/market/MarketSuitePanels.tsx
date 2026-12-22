"use client"

import { useState } from "react"
import { formatEther, parseEther } from "viem"
import { useAccount, useReadContract, useWriteContract } from "wagmi"
import { MarketAirdropABI, MarketStakingABI, MarketTokenABI, MARKET_SUITE } from "@/lib/marketSuite"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"

function SuiteNotice() {
  return <p className="card rounded-xl border border-(--text)/15 p-5 text-sm text-(--muted)">MARKET todavía no está desplegado en esta instalación.</p>
}

export function AirdropPanel() {
  const { address } = useAccount()
  const [message, setMessage] = useState("")
  const { writeContract, isPending } = useWriteContract()
  const next = useReadContract({ address: MARKET_SUITE.airdrop, abi: MarketAirdropABI, functionName: "nextClaimAt", args: address ? [address] : undefined, chainId: DATA_CHAIN_ID, query: { enabled: !!address && !!MARKET_SUITE.airdrop } })
  if (!MARKET_SUITE.airdrop) return <SuiteNotice />
  return <section className="card rounded-2xl border border-(--text)/15 p-6"><p className="text-sm text-(--muted)">Airdrop recurrente</p><h2 className="mt-2 text-3xl">100 MARKET</h2><p className="mt-2 text-sm text-(--muted)">Un claim por wallet cada 24 horas. Próximo claim: {next.data && next.data > BigInt(Math.floor(Date.now() / 1000)) ? new Date(Number(next.data) * 1000).toLocaleString() : "disponible"}</p><button className="action mt-6" disabled={!address || isPending || !!(next.data && next.data > BigInt(Math.floor(Date.now() / 1000)))} onClick={() => { setMessage(""); writeContract({ address: MARKET_SUITE.airdrop!, abi: MarketAirdropABI, functionName: "claim", chainId: DATA_CHAIN_ID }, { onSuccess: () => setMessage("Claim enviado."), onError: e => setMessage(e.message) }) }}>{isPending ? "Confirmando…" : "Solicitar MARKET"}</button>{message && <p className="mt-3 text-sm">{message}</p>}</section>
}

export function StakingPanel() {
  const { address } = useAccount()
  const [amount, setAmount] = useState("")
  const [message, setMessage] = useState("")
  const { writeContract, isPending } = useWriteContract()
  const pos = useReadContract({ address: MARKET_SUITE.staking, abi: MarketStakingABI, functionName: "positions", args: address ? [address] : undefined, chainId: DATA_CHAIN_ID, query: { enabled: !!address && !!MARKET_SUITE.staking } })
  const earned = useReadContract({ address: MARKET_SUITE.staking, abi: MarketStakingABI, functionName: "earned", args: address ? [address] : undefined, chainId: DATA_CHAIN_ID, query: { enabled: !!address && !!MARKET_SUITE.staking } })
  const bal = useReadContract({ address: MARKET_SUITE.token, abi: MarketTokenABI, functionName: "balanceOf", args: address ? [address] : undefined, chainId: DATA_CHAIN_ID, query: { enabled: !!address && !!MARKET_SUITE.token } })
  if (!MARKET_SUITE.staking || !MARKET_SUITE.token) return <SuiteNotice />
  const staked = pos.data?.[0] ?? BigInt(0)
  const parsed = (() => { try { return parseEther(amount || "0") } catch { return BigInt(0) } })()
  const send = (functionName: "stake" | "unstake" | "claimRewards", args: readonly [] | readonly [bigint] = []) => writeContract({ address: MARKET_SUITE.staking!, abi: MarketStakingABI, functionName, args, chainId: DATA_CHAIN_ID }, { onSuccess: () => { setMessage("Transacción confirmada."); void pos.refetch(); void earned.refetch(); void bal.refetch() }, onError: e => setMessage(e.message) })
  return <section className="card rounded-2xl border border-(--text)/15 p-6"><div className="grid gap-5 sm:grid-cols-3"><div><p className="text-xs text-(--muted)">En staking</p><strong className="text-xl">{formatEther(staked)} MARKET</strong></div><div><p className="text-xs text-(--muted)">Recompensas estimadas</p><strong className="text-xl">{formatEther(earned.data ?? BigInt(0))} MARKET</strong></div><div><p className="text-xs text-(--muted)">Disponible</p><strong className="text-xl">{formatEther(bal.data ?? BigInt(0))} MARKET</strong></div></div><label className="mt-6 block text-sm">Cantidad<input className="mt-2 w-full rounded-xl border border-(--text)/20 bg-transparent p-3" value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.0" /></label><div className="mt-4 flex flex-wrap gap-3"><button className="action" disabled={!address || isPending || parsed <= 0n} onClick={() => { writeContract({ address: MARKET_SUITE.token!, abi: MarketTokenABI, functionName: "approve", args: [MARKET_SUITE.staking!, parsed], chainId: DATA_CHAIN_ID }, { onSuccess: () => send("stake", [parsed]), onError: e => setMessage(e.message) }) }}>Depositar</button><button className="action" disabled={!address || isPending || parsed <= 0n || parsed > staked} onClick={() => send("unstake", [parsed])}>Retirar</button><button className="action" disabled={!address || isPending || (earned.data ?? 0n) === 0n} onClick={() => send("claimRewards")}>Reclamar recompensas</button></div>{message && <p className="mt-3 break-words text-sm">{message}</p>}</section>
}
