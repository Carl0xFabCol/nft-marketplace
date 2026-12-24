"use client"

import { useState } from "react"
import { ArrowDown, ChevronDown, ChevronRight, Plus, Search } from "lucide-react"
import { Change } from "@/components/ui/Change"
import { EmptyState } from "@/components/ui/EmptyState"
import { HoverLink } from "@/components/ui/HoverLink"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { PairMark, TokenMark } from "@/components/ui/Emblem"
import { formatNumber, formatPercent } from "@/lib/uniswap/format"
import { feeLabel } from "@/lib/uniswap/pools"
import { isNative, MARKET, NATIVE, pairPath, type Token } from "@/lib/uniswap/tokens"
import type { Market, PoolSummary, TokenSummary } from "@/services/pools.service"
import { Eth } from "./Eth"
import { readablePrice } from "./price"

interface Group extends TokenSummary {
  pools: PoolSummary[]
  bestApr: number | null
}

const FILTERS: { label: string; test: (token: Token) => boolean }[] = [
  { label: "All", test: () => true },
  { label: "Stablecoins", test: ({ kind }) => kind === "stable" },
  { label: "DeFi", test: ({ kind }) => kind === "defi" },
]

const COLUMNS = [
  { key: "price", label: "Price" },
  { key: "liquidity", label: "Liquidity" },
  { key: "volume", label: "24h volume" },
  { key: "bestApr", label: "Est. APR" },
] as const
type Column = (typeof COLUMNS)[number]["key"]

/** Each token with the pools it is in. A pool is under both of its tokens. */
function groupByToken({ tokens, pools }: Market): Group[] {
  return tokens.flatMap((summary) => {
    const its = pools.filter((pool) => pool.tokens.some(({ address }) => address === summary.token.address))
    const aprs = its.flatMap(({ apr }) => (apr === null ? [] : [apr]))
    return its.length ? [{ ...summary, pools: its, bestApr: aprs.length ? Math.max(...aprs) : null }] : []
  })
}

/** The pools under their tokens, to filter, search and sort. */
export function PoolExplorer({ market }: { market: Market | null }) {
  const [filter, setFilter] = useState(FILTERS[0])
  const [text, setText] = useState("")
  const [sort, setSort] = useState<Column>("liquidity")
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())

  const groups = market ? groupByToken(market) : []
  const query = text.trim().toLowerCase()
  const shown = groups
    .filter(({ token }) => filter.test(token) && [token.symbol, token.name, token.address].some((value) => value.toLowerCase().includes(query)))
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1))
  const toggle = (address: string) => {
    const next = new Set(open)
    if (!next.delete(address)) next.add(address)
    setOpen(next)
  }

  return (
    <section>
      <div className="ranking-head explorer-head">
        <h2>Explore</h2>
        <div className="choices" role="group" aria-label="Which tokens">
          {FILTERS.map((each) => (
            <button key={each.label} type="button" aria-pressed={each === filter} onClick={() => setFilter(each)}>{each.label} <span>{groups.filter(({ token }) => each.test(token)).length}</span></button>
          ))}
        </div>
        <label className="field">
          <Search size={16} className="shrink-0 text-(--muted)" />
          <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Search tokens" placeholder="Search tokens" autoComplete="off" spellCheck={false} maxLength={64} />
        </label>
        <HoverLink className="action" href="/pools/new"><Plus size={17} /> New position</HoverLink>
      </div>

      {!groups.length ? <EmptyState art="search">{market ? "No pools yet" : "The pools could not be read. Reload the page to try again."}</EmptyState> : (
        <div className="courses-list">
          <div className="course labels">
            <span>Token</span>
            {COLUMNS.map(({ key, label }) => <button key={key} type="button" aria-pressed={sort === key} aria-label={`Sort by ${label}`} onClick={() => setSort(key)}>{sort === key && <ArrowDown size={13} />}{label}</button>)}
          </div>
          {MARKET && !groups.some(({ token }) => token.address === MARKET?.address) && filter.test(MARKET) && !query && <MarketInvitation token={MARKET} />}
          {shown.map((group) => <TokenCourse key={group.token.address} group={group} open={open.has(group.token.address)} onToggle={() => toggle(group.token.address)} />)}
          {!shown.length && <p className="note py-8 text-center">No token in these pools matches. To use any other one, open a position with its address.</p>}
        </div>
      )}
    </section>
  )
}

/** The token of the app is worth a place in the list before it has a pool. */
function MarketInvitation({ token }: { token: Token }) {
  return (
    <HoverLink className="course" href={`/pools/new/${pairPath(NATIVE, token)}`}>
      <span className="collection-id"><TokenMark token={token} /><span>{token.symbol}<small>No pool yet</small></span></span>
      <span className="invitation">Create the first one and set its price</span>
      <ChevronRight size={18} />
    </HoverLink>
  )
}

function TokenCourse({ group: { token, price, change, liquidity, volume, pools, bestApr }, open, onToggle }: { group: Group; open: boolean; onToggle: () => void }) {
  const id = `pools-of-${token.symbol}`
  return (
    <div className="course-group" data-open={open ? "" : undefined}>
      <button type="button" className="course" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="collection-id"><TokenMark token={token} /><span>{token.symbol}<small>{pools.length === 1 ? "1 pool" : `${pools.length} pools`}</small></span></span>
        <span>{isNative(token.address) ? "—" : <><Eth amount={price} /><small><Change value={change} /></small></>}</span>
        <span><Eth amount={liquidity} /></span>
        <span><Eth amount={volume} /></span>
        <span>{bestApr === null ? "—" : <><span className="unit">Up to</span> <b className="apr">{formatPercent(bestApr)}</b></>}</span>
        <ChevronDown size={18} />
      </button>
      {open && <div id={id}>{pools.map((pool) => <PoolCourse key={pool.id} pool={pool} />)}</div>}
    </div>
  )
}

function PoolCourse({ pool: { id, key, tokens, price, value, volume, apr } }: { pool: PoolSummary }) {
  const shown = readablePrice(price, tokens)
  return (
    <HoverLink className="course" href={`/pools/${id}`}>
      <span className="collection-id"><PairMark tokens={tokens} /><span>{tokens[0].symbol} / {tokens[1].symbol}<small>{feeLabel(key.fee)} fee</small></span></span>
      <span>{formatNumber(shown.value)}<small>{shown.unit}</small></span>
      <span>{value === null ? "—" : <>{formatNumber(value)} <NativeSymbol className="unit" /></>}</span>
      <span><Eth amount={volume.day} /></span>
      <span>{apr === null ? "—" : <b className="apr">{formatPercent(apr)}</b>}</span>
      <ChevronRight size={18} />
    </HoverLink>
  )
}
