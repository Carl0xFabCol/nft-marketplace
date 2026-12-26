"use client"

import { memo, useCallback, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import type { EnrichedUserNFT } from "@/types/user.types"
import type { UseBatchOperationsReturn } from "@/hooks/useBatchOperations"
import { Bone } from "@/components/ui/Skeleton"
import { HoverLink } from "@/components/ui/HoverLink"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { IpfsImage } from "@/components/features/nft/IpfsImage"
import { formatWei } from "@/lib/wei"

// Only owners looking at a bid need the acceptance flow and its contract code.
const AcceptTopBid = dynamic(() => import("./AcceptTopBid"), { ssr: false })

/** The batches a card is in, as shown on its badge. */
export type CardBadge = "LIST" | "DELIST" | "APPROVE" | "BUY / BID" | "BUY" | "BID"

export function cardBadge(nft: EnrichedUserNFT, { isInBatch }: UseBatchOperationsReturn): CardBadge | null {
  if (isInBatch(nft, "list")) return "LIST"
  if (isInBatch(nft, "delist")) return "DELIST"
  if (isInBatch(nft, "approve")) return "APPROVE"
  const buy = isInBatch(nft, "buy"), bid = isInBatch(nft, "bid")
  if (buy && bid) return "BUY / BID"
  return buy ? "BUY" : bid ? "BID" : null
}

/**
 * What a click on a card does. The function never changes, so that selecting one
 * card does not render the others again; it reads the batches when it is called.
 */
export function useCardToggle(batchOps: UseBatchOperationsReturn, own?: { approvals: Map<string, boolean> }) {
  const latest = useRef({ batchOps, own })
  useEffect(() => {
    latest.current = { batchOps, own }
  })

  return useCallback((nft: EnrichedUserNFT) => {
    const { batchOps: { addToBatch, removeFromBatch, isInBatch }, own } = latest.current
    const item = { ...nft, price: nft.active_listing?.price, seller_wallet: nft.active_listing?.seller_wallet }
    const toggle = (type: "buy" | "bid") => (isInBatch(item, type) ? removeFromBatch : addToBatch)(item, type)

    if (!own) {
      if (item.price) toggle("buy")
      toggle("bid")
      return
    }
    const current = (["approve", "list", "delist"] as const).find((type) => isInBatch(item, type))
    if (current) removeFromBatch(item, current)
    else if (!own.approvals.get(nft.collection_address.toLowerCase())) addToBatch(item, "approve")
    else addToBatch(item, nft.active_listing ? "delist" : "list")
  }, [])
}

const BADGE_CLASS: Record<CardBadge, { card: string; label: string }> = {
  LIST: { card: "border-(--accent)!", label: "border-(--accent)! text-(--accent)!" },
  DELIST: { card: "border-[#8a5a00]!", label: "border-[#8a5a00]! text-[#8a5a00]!" },
  APPROVE: { card: "border-(--text)!", label: "border-(--text) text-(--text)" },
  "BUY / BID": { card: "border-(--accent)!", label: "border-(--accent)! text-(--accent)!" },
  BUY: { card: "border-(--accent)!", label: "border-(--accent)! text-(--accent)!" },
  BID: { card: "border-[#8a5a00]!", label: "border-[#8a5a00]! text-[#8a5a00]!" },
}

interface NFTCardProps {
  token: EnrichedUserNFT
  badge: CardBadge | null
  onToggle: (token: EnrichedUserNFT) => void
  /** The connected wallet owns the token, so it can accept bids on it. */
  isOwner: boolean
  isUserPage?: boolean
  onBidAccepted?: (token: EnrichedUserNFT) => void
}

export const NFTCard = memo(function NFTCard({ token, badge, onToggle, isOwner, isUserPage = false, onBidAccepted }: NFTCardProps) {
  const [bidHovered, setBidHovered] = useState(false)
  // Once loaded it stays, or leaving the row would close its confirmation.
  const [bidOpened, setBidOpened] = useState(false)
  const canAccept = isOwner && !!token.topBid
  const listingPrice = token.active_listing?.price

  return (
    <div className={`nft relative transition-colors flex flex-col justify-between ${badge ? BADGE_CLASS[badge].card : ""}`}>
      <div className="flex flex-col h-full">
        <div className="nft-art relative w-full aspect-square cursor-pointer overflow-hidden" onClick={() => onToggle(token)}>
          {badge && (
            <div className={`absolute left-3 top-3 z-10 bg-(--bg-secondary) rounded text-xs border px-2 py-1 font-bold shadow-lg ${BADGE_CLASS[badge].label}`}>
              {badge}
            </div>
          )}

          <IpfsImage src={token.image_url} alt={token.metadata?.name || token.name || "NFT"} className="w-full h-full object-cover transition-transform duration-300 motion-safe:hover:scale-105" />
        </div>
        <div className="transition-opacity flex flex-col w-full flex-1">
          <div className="flex flex-col     w-full justify-between lg:text-sm text-xs">
            <div className="flex flex-col gap-1 items-start px-2 pt-3 break-all">
              <HoverLink href={`/collection/${token.collection_address}/${token.token_id}`} className="block max-w-full truncate font-semibold hover:text-(--accent)">
                <span>
                  {token.name || token.metadata?.name || `#${token.token_id}`}
                </span>
              </HoverLink>
              <div className="flex gap-2  text-xs lg:text-sm items-center ">
                {listingPrice != null ? (
                  <><span className="font-bold">{formatWei(listingPrice, 18)}</span><NativeSymbol /></>
                ) : <span className="text-(--muted)">Not listed</span>}
                {isUserPage && token.active_listing?.status === "pending" && (
                  <span className="text-[10px] uppercase tracking-wide opacity-70 px-1.5 py-0.5 rounded border border-(--accent)/40 text-(--accent)">Pending…</span>
                )}
              </div>
            </div>

            <div className="flex flex-col px-2 pt-1 pb-3 text-xs text-(--muted) relative break-all">
              <div
                className="flex flex-row gap-2"
                onMouseEnter={() => {
                  if (!canAccept) return
                  setBidHovered(true)
                  setBidOpened(true)
                }}
                onMouseLeave={() => setBidHovered(false)}
              >
                <span>Top bid:</span>
                <span className="flex gap-2 items-center">
                  {token.topBid && formatWei(token.topBid.price, 18)}
                  {token.topBid && <NativeSymbol />}
                  {!token.topBid && "-"}
                </span>
                {canAccept && bidOpened && <AcceptTopBid token={token} visible={bidHovered} onAccepted={onBidAccepted} />}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})

export function NftCardSkeletons({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className="nft" aria-hidden>
      <div className="nft-art w-full aspect-square" />
      <div className="lg:text-sm text-xs">
        <div className="flex flex-col gap-1 items-start px-2 pt-3">
          <Bone>Collection #000</Bone>
          <Bone className="text-xs lg:text-sm">Not listed</Bone>
        </div>
        <div className="flex px-2 pt-1 pb-3 text-xs"><Bone>Top bid: 0.000</Bone></div>
      </div>
    </div>
  ))
}
