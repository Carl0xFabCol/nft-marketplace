"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { useQuery } from "@tanstack/react-query"
import type { Hex } from "viem"
import { usePublicClient } from "wagmi"
import { PairMark } from "@/components/ui/Emblem"
import { HoverLink } from "@/components/ui/HoverLink"
import { Presence } from "@/components/ui/Presence"
import { Bone } from "@/components/ui/Skeleton"
import { newDeadline, usePositions, useSendPosition } from "@/hooks/useUniswap"
import { useWallet } from "@/hooks/useWallet"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { isUserRejection } from "@/lib/contractErrors"
import { uniswapErrorMessage } from "@/lib/uniswap/errors"
import { formatAmount, formatNumber } from "@/lib/uniswap/format"
import { fullRange, priceAtTick, priceFromSqrt } from "@/lib/uniswap/math"
import { feeLabel } from "@/lib/uniswap/pools"
import { encodeCollect, type Position } from "@/lib/uniswap/positions"
import { isNative, readTokens, sameAddress, type Token } from "@/lib/uniswap/tokens"
import type { Tokens } from "./useDeposit"

const PositionDialog = dynamic(() => import("./PositionDialog"), { ssr: false })

/** The range of a position in words, the way round that gives prices above one. */
function rangeText({ pool, tickLower, tickUpper }: Position, [token0, token1]: Tokens) {
  const [min, max] = fullRange(pool.key.tickSpacing)
  if (tickLower <= min && tickUpper >= max) return "Every price"
  const inverted = priceFromSqrt(pool.sqrtPriceX96, token0.decimals, token1.decimals) < 1
  const at = (tick: number) => {
    const price = priceAtTick(tick, token0.decimals, token1.decimals)
    return formatNumber(tick <= min ? (inverted ? Infinity : 0) : tick >= max ? (inverted ? 0 : Infinity) : inverted ? 1 / price : price)
  }
  const [low, high] = inverted ? [at(tickUpper), at(tickLower)] : [at(tickLower), at(tickUpper)]
  return `${low} to ${high} ${inverted ? `${token0.symbol} per ${token1.symbol}` : `${token1.symbol} per ${token0.symbol}`}`
}

const isInRange = ({ pool, tickLower, tickUpper }: Position) => pool.tick >= tickLower && pool.tick < tickUpper

/** The positions of the wallet, all of them or those of one pool. Nothing without a wallet. */
export function Positions({ poolId }: { poolId?: Hex }) {
  const client = usePublicClient({ chainId: DATA_CHAIN_ID })
  const { isConnected } = useWallet()
  const { data, isError, refetch } = usePositions()
  const [open, setOpen] = useState<{ id: bigint; action: "add" | "remove" } | null>(null)

  const positions = data?.filter(({ pool }) => !poolId || pool.id === poolId)
  const addresses = [...new Set(positions?.flatMap(({ pool }) => [pool.key.currency0, pool.key.currency1]))]
  const { data: tokens } = useQuery({
    queryKey: ["tokens", addresses.join().toLowerCase()],
    enabled: !!client && addresses.length > 0,
    staleTime: Infinity,
    queryFn: () => readTokens(client!, addresses),
  })
  const tokenAt = (address: string): Token => tokens?.find((token) => sameAddress(token.address, address)) ?? { address: address as Token["address"], symbol: `${address.slice(0, 6)}…`, name: "", decimals: 18 }

  if (!isConnected) return null
  const chosen = positions?.find(({ id }) => id === open?.id)
  return (
    <section className="positions" aria-label="Your positions">
      <h2>Your positions</h2>
      {isError ? <p className="note">They could not be read. <button className="quiet" onClick={() => refetch()}>Try again</button></p>
        : !data || (addresses.length > 0 && !tokens) ? <PositionSkeleton />
        : positions?.length ? positions.map((position) => (
          <PositionRow
            key={position.id.toString()} position={position}
            // Pools with a hook have no page here.
            linked={!poolId && isNative(position.pool.key.hooks)}
            tokens={[tokenAt(position.pool.key.currency0), tokenAt(position.pool.key.currency1)]}
            onOpen={(action) => setOpen({ id: position.id, action })}
          />
        ))
        : <p className="note">{poolId ? "You have nothing in this pool yet." : "You have none yet. Open one in any pool below, or create your own."}</p>}
      <Presence>
        {open && chosen && (
          <PositionDialog position={chosen} action={open.action} tokens={[tokenAt(chosen.pool.key.currency0), tokenAt(chosen.pool.key.currency1)]} onClose={() => setOpen(null)} />
        )}
      </Presence>
    </section>
  )
}

function PositionRow({ position, tokens, linked, onOpen }: { position: Position; tokens: Tokens; linked: boolean; onOpen: (action: "add" | "remove") => void }) {
  const send = useSendPosition()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { pool, amounts, fees } = position
  const active = isInRange(position)
  const name = `${tokens[0].symbol} / ${tokens[1].symbol}`

  const collect = async () => {
    setBusy(true)
    setError(null)
    try {
      await send(encodeCollect(position, BigInt(newDeadline())), { pending: "Collecting your fees…", done: "Fees collected", failed: "The fees were not collected" })
    } catch (reason) {
      if (!isUserRejection(reason)) setError(uniswapErrorMessage(reason, "The fees could not be collected. Try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="position">
      <div className="collection-id">
        <PairMark tokens={tokens} />
        <span>{linked ? <HoverLink className="hover:text-(--accent)" href={`/pools/${pool.id}`}>{name}</HoverLink> : name}<small>{feeLabel(pool.key.fee)} fee</small></span>
      </div>
      <dl>
        <div><dt>Price range</dt><dd>{rangeText(position, tokens)}<small className={active ? "in-range" : "warning"}>{active ? "In range, earning fees" : "Out of range, earning nothing"}</small></dd></div>
        <div><dt>Deposited</dt><dd>{tokens.map((token, i) => <span key={token.address}>{formatAmount(amounts[i], token.decimals)} {token.symbol}</span>)}</dd></div>
        <div><dt>Fees to collect</dt><dd>{tokens.map((token, i) => <span key={token.address}>{formatAmount(fees[i], token.decimals)} {token.symbol}</span>)}</dd></div>
      </dl>
      <div className="choices">
        <button type="button" disabled={busy || (fees[0] === 0n && fees[1] === 0n)} onClick={collect}>{busy ? "Collecting…" : "Collect fees"}</button>
        <button type="button" disabled={busy} onClick={() => onOpen("add")}>Add</button>
        <button type="button" disabled={busy} onClick={() => onOpen("remove")}>Remove</button>
      </div>
      {error && <p className="note failure" role="alert">{error}</p>}
    </article>
  )
}

function PositionSkeleton() {
  return (
    <article className="position" aria-hidden>
      <div className="collection-id"><PairMark tokens={[{ symbol: " " }, { symbol: " " }]} /><span><Bone>ETH / USDC</Bone><small><Bone>0.3% fee</Bone></small></span></div>
      <dl>{["Price range", "Deposited", "Fees to collect"].map((label) => <div key={label}><dt>{label}</dt><dd><span><Bone>0.000000 ETH</Bone></span><span><Bone>0,000.00 USDC</Bone></span></dd></div>)}</dl>
    </article>
  )
}
