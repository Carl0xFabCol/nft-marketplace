"use client"

import { useState } from "react"
import { Carving, TokenEmblem, TokenMark } from "@/components/ui/Emblem"
import { Change } from "@/components/ui/Change"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { useRecentTokens } from "@/hooks/useRecentTokens"
import { formatNumber } from "@/lib/uniswap/format"
import { isNative, MARKET, NATIVE, sameAddress, TOKENS, type Token } from "@/lib/uniswap/tokens"
import type { TokenSummary } from "@/services/pools.service"
import { pairWith, SwapForm, type Pair } from "./SwapForm"

interface Props {
  from?: Token
  to?: Token
  /** The most traded first. Null when they could not be read. */
  tokens: TokenSummary[] | null
  /** Under the title. */
  about: string
}

/** The page to swap: the two tokens carved over the form, and next to it the ones people trade. */
export function SwapStand({ from = NATIVE, to, tokens, about }: Props) {
  const [pair, setPair] = useState<Pair>(() => [from, to ?? [MARKET, ...TOKENS].find((token) => token && !sameAddress(token.address, from.address))!])
  const recent = useRecentTokens()
  const receive = (token: Token) => setPair(pairWith(pair, 1, token))
  const ranked = tokens?.filter(({ token }) => !isNative(token.address))

  return (
    <>
      <Carving />
      <header className="swap-head">
        <div>
          <h1>Swap</h1>
          <p>{about}</p>
        </div>
        <div className="arcade" aria-hidden>
          {/* A new coin each time, so that it settles in its niche. */}
          {pair.map((token, i) => <span key={i}><TokenEmblem key={token.address} token={token} /></span>)}
        </div>
      </header>

      <div className="swap-grid">
        <SwapForm pair={pair} onPair={setPair} />
        <div className="swap-side">
          <section>
            <header><h2>Most traded today</h2><p>Against <NativeSymbol /></p></header>
            {ranked ? (
              <ol className="ranking">
                {ranked.map(({ token, volume, change }, i) => (
                  <li key={token.address}>
                    <button type="button" onClick={() => receive(token)} aria-label={`Receive ${token.symbol}`}>
                      <span>{i + 1}</span>
                      <TokenMark token={token} />
                      <span>{token.symbol}<small>{token.name}</small></span>
                      <span>{volume === null ? "—" : <>{formatNumber(volume)} <NativeSymbol className="unit" /></>}<small><Change value={change} /></small></span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : <p className="note">The pools could not be read. Reload the page to try again.</p>}
          </section>
          {recent.length > 0 && (
            <section>
              <header><h2>Your recent tokens</h2><p>On this device</p></header>
              <div className="recent">
                {recent.map((token) => <button key={token.address} type="button" className="token-pill" onClick={() => receive(token)}><TokenMark token={token} /> {token.symbol}</button>)}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
