"use client"

import { useState, type RefObject } from "react"
import { useQuery } from "@tanstack/react-query"
import { Search } from "lucide-react"
import { isAddress } from "viem"
import { useChainReader } from "@/hooks/useChainReader"
import { TokenMark } from "@/components/ui/Emblem"
import { Modal } from "@/components/ui/Modal"
import { useBalances } from "@/hooks/useUniswap"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { formatAmount } from "@/lib/uniswap/format"
import { listedToken, readTokens, TOKENS, type Token } from "@/lib/uniswap/tokens"

interface Props {
  onPick: (token: Token) => void
  onClose: () => void
  /** The button it turns out of. */
  origin?: RefObject<HTMLElement | null>
}

/** Loaded with next/dynamic when it opens. */
export default function TokenPicker({ onPick, onClose, origin }: Props) {
  const [text, setText] = useState("")
  const client = useChainReader({ chainId: DATA_CHAIN_ID })
  const query = text.trim()
  const byAddress = isAddress(query, { strict: false }) && !listedToken(query)
  const { data: found, isFetching } = useQuery({
    queryKey: ["token", query.toLowerCase()],
    enabled: byAddress && !!client,
    staleTime: Infinity,
    queryFn: () => readTokens(client!, [query.toLowerCase()]),
  })

  const matches = TOKENS.filter(({ symbol, name, address }) => [symbol, name, address].some((value) => value.toLowerCase().includes(query.toLowerCase())))
  const tokens = byAddress ? found ?? [] : matches
  const balanceOf = useBalances(tokens)

  return (
    <Modal id="token-picker" title="Choose a token" onClose={onClose} origin={origin} headerClassName="pb-0!" panelClassName="w-[430px]">
      <div className="p-5 pt-2 flex flex-col gap-3">
        <label className="field">
          <Search size={16} className="shrink-0 text-(--muted)" />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Symbol or address" placeholder="Symbol or address" autoComplete="off" spellCheck={false} maxLength={64} />
        </label>
        {byAddress && tokens.length > 0 && (
          <p className="note warning">This token is not on our list. Anyone can create one with any name, so make sure the address is the right one.</p>
        )}
        <div className="token-list">
          {tokens.map((token) => {
            const balance = balanceOf(token)
            return (
              <button key={token.address} type="button" onClick={() => { onPick(token); onClose() }}>
                <TokenMark token={token} />
                <span>{token.symbol}<small>{token.name}</small></span>
                {balance !== undefined && <b>{formatAmount(balance, token.decimals)}</b>}
              </button>
            )
          })}
        </div>
        {!tokens.length && <p className="note text-center py-6">{isFetching ? "Looking for this token…" : byAddress ? "There is no token at this address." : "No token on our list matches. Paste its address to use it."}</p>}
      </div>
    </Modal>
  )
}
