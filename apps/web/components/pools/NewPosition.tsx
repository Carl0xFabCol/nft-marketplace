"use client"

import { useRef, useState } from "react"
import dynamic from "next/dynamic"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown } from "lucide-react"
import { useChainReader } from "@/hooks/useChainReader"
import { TokenMark } from "@/components/ui/Emblem"
import { Presence, TURN_MS } from "@/components/ui/Presence"
import { UNISWAP_KEY } from "@/hooks/useUniswap"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { FEE_TIERS, feeLabel, poolId, poolKey, readPools } from "@/lib/uniswap/pools"
import { MARKET, NATIVE, sameAddress, sortTokens, type Token } from "@/lib/uniswap/tokens"
import { PositionEditor } from "./PositionEditor"

const TokenPicker = dynamic(() => import("@/components/swap/TokenPicker"), { ssr: false })

/** The pool is chosen here: the tokens and its fee. */
export function NewPosition({ a = NATIVE, b = MARKET }: { a?: Token; b?: Token }) {
  const [pair, setPair] = useState<[Token, Token | undefined]>([a, b && sameAddress(a.address, b.address) ? undefined : b])
  const [tier, setTier] = useState<(typeof FEE_TIERS)[number]>(FEE_TIERS[2])
  const [picking, setPicking] = useState<0 | 1 | null>(null)
  const firstButton = useRef<HTMLButtonElement>(null)
  const secondButton = useRef<HTMLButtonElement>(null)
  const client = useChainReader({ chainId: DATA_CHAIN_ID })

  const tokens = pair[1] ? sortTokens(pair[0], pair[1]) : null
  const { data: existing } = useQuery({
    queryKey: [UNISWAP_KEY, "tiers", tokens?.map((token) => token.address).join()],
    enabled: !!tokens && !!client,
    queryFn: async () => new Set((await readPools(client!, FEE_TIERS.map((each) => poolKey(tokens![0], tokens![1], each)))).map(({ id }) => id)),
  })

  const choose = (side: 0 | 1, token: Token) => {
    const other = pair[1 - side]
    const next: [Token, Token | undefined] = side === 0 ? [token, pair[1]] : [pair[0], token]
    // The token of the other side changes places with this one.
    if (other && sameAddress(other.address, token.address)) next[1 - side] = pair[side] as Token
    setPair(next)
  }

  return (
    <>
      <PositionEditor key={tokens ? poolId(poolKey(tokens[0], tokens[1], tier)) : "none"} tokens={tokens} tier={tier}>
        <section className="grid gap-3">
          <h2>Tokens</h2>
          <div className="flex flex-wrap gap-3">
            {([0, 1] as const).map((side) => {
              const token = pair[side]
              return (
                <button key={side} ref={side === 0 ? firstButton : secondButton} type="button" className="field pair-choice" onClick={() => setPicking(side)}>
                  {token ? <><TokenMark token={token} /> {token.symbol}</> : "Choose a token"} <ChevronDown size={17} className="ml-auto text-(--accent)" />
                </button>
              )
            })}
          </div>
        </section>
        <section className="grid gap-3">
          <h2>Fee</h2>
          <p className="note max-w-[60ch]">What each swap pays to those who provide the liquidity.</p>
          <div className="tiers" role="group" aria-label="Fee of the pool">
            {FEE_TIERS.map((each) => (
              <button key={each.fee} type="button" aria-pressed={each.fee === tier.fee} onClick={() => setTier(each)}>
                <b>{feeLabel(each.fee)}</b>
                <span>{each.use}</span>
                {tokens && existing && <small>{existing.has(poolId(poolKey(tokens[0], tokens[1], each))) ? "Pool open" : "No pool yet"}</small>}
              </button>
            ))}
          </div>
        </section>
      </PositionEditor>
      <Presence closeMs={TURN_MS}>{picking !== null && <TokenPicker key={picking} origin={picking === 0 ? firstButton : secondButton} onPick={(token) => choose(picking, token)} onClose={() => setPicking(null)} />}</Presence>
    </>
  )
}
