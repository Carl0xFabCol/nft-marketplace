"use client"

import { useTx } from "@/app/context/TxContext"
import { useAcceptCollectionBid, useAcceptTokenBid } from "@/hooks/useBidActions"
import { useEnsureApproval } from "@/hooks/useEnsureApproval"
import { EnrichedUserNFT } from "@/types/user.types"
import { UseBatchOperationsReturn } from "@/hooks/useBatchOperations"
import { motion } from "framer-motion"
import Link from "next/link"
import { useState } from "react"
import { Bone } from "@/components/ui/Skeleton"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { useConnection, usePublicClient } from "wagmi"
import { Address } from "viem"
import { IpfsImage } from "@/components/features/nft/IpfsImage"
import { waitForTxConfirmation } from "@/lib/tx"
import { assertWalletChain, chainGuardErrorMessage } from "@/lib/chainGuard"
import type { AcceptQuote } from "@/lib/bidAcceptance"
import { AcceptBidConfirm } from "@/components/features/nft/AcceptBidConfirm"
import { formatWei } from "@/lib/wei"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"

type NftCardToken = EnrichedUserNFT & {
  /** wei, exact decimal-integer text */
  price?: string
  seller_wallet?: string | null
}

interface NFTCardProps {
  token: NftCardToken
  isUserPage?: boolean
  index?: number
  batchOps: UseBatchOperationsReturn
  approvalMap?: Map<string, boolean> | null
  onBidAccepted?: (token: NftCardToken) => void
}

export function NFTCard({ token, isUserPage = false, index, batchOps, approvalMap = null, onBidAccepted }: NFTCardProps) {
  const [bidHovered, setBidHovered] = useState<boolean>(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const { addToBatch, isInBatch, removeFromBatch } = batchOps
  const { address, chainId: connectedChainId } = useConnection()
  const publicClient = usePublicClient({ chainId: token.chain_id })
  const { quoteTokenBid, acceptTokenBid } = useAcceptTokenBid(token.chain_id)
  const { quoteCollectionBid, acceptCollectionBid } = useAcceptCollectionBid(token.chain_id)
  const [pendingQuote, setPendingQuote] = useState<AcceptQuote | null>(null)
  const [accepting, setAccepting] = useState(false)
  const { ensureApproval } = useEnsureApproval(token.chain_id)
  const { addTx, removeTx, updateTx } = useTx()
  const handleNFTClick = (nft: NftCardToken, e: React.MouseEvent) => {
    if (isUserPage) {
      const isApproved = approvalMap?.get(nft.collection_address.toLowerCase())

      if (!isInBatch(nft, "list") && !isInBatch(nft, "approve") && !isInBatch(nft, "delist")) {
        if (isApproved) {
          if (Boolean(nft.active_listing)) {
            addToBatch(nft, "delist")
          } else {
            addToBatch(nft, "list")
          }
        } else {
          addToBatch(nft, "approve")
        }
      } else {
        if (isInBatch(nft, "approve")) {
          removeFromBatch(nft, "approve")
        } else if (isInBatch(nft, "list")) {
          removeFromBatch(nft, "list")
        } else if (isInBatch(nft, "delist")) {
          removeFromBatch(nft, "delist")
        }
      }

      return
    }

    if (e.target instanceof HTMLElement && e.target.id === "col_link") {
      return
    }

    const isListed = Boolean(nft.price)

    if (isListed) {
      if (batchOps.isInBatch(nft, "buy")) {
        batchOps.removeFromBatch(nft, "buy")
      } else {
        batchOps.addToBatch(nft, "buy")
      }
    }

    if (batchOps.isInBatch(nft, "bid")) {
      batchOps.removeFromBatch(nft, "bid")
    } else {
      batchOps.addToBatch(nft, "bid")
    }
  }

  const getBorderClass = (nft: NftCardToken) => {
    if (isUserPage) {
      const isApproved = approvalMap?.get(nft.collection_address.toLowerCase())

      if (isInBatch(nft, "list")) return "border-(--accent)!"
      if (isInBatch(nft, "approve")) return "border-white!"
      if (isInBatch(nft, "delist")) return "border-[#c19137]!"

      if (!isApproved) return "peer-hover:border-white!"
      if (Boolean(nft.active_listing)) return "peer-hover:border-[#c19137]!"
      return "peer-hover:border-(--accent)!"
    } else {
      if (batchOps.isInBatch(nft, "buy")) return "border-(--accent)!"
      if (batchOps.isInBatch(nft, "bid")) return "border-[#c19137]!"
      return ""
    }
  }

  const getBadgeLabel = (nft: EnrichedUserNFT) => {
    if (isInBatch(nft, "list")) return "LIST"
    if (isInBatch(nft, "delist")) return "DELIST"
    if (isInBatch(nft, "approve")) return "APPROVE"
    if (isInBatch(nft, "buy") && isInBatch(nft, "bid")) return "BUY / BID"
    if (isInBatch(nft, "buy")) return "BUY"
    if (isInBatch(nft, "bid")) return "BID"
    return null
  }

  const getBadgeClass = (nft: EnrichedUserNFT) => {
    if (isInBatch(nft, "list")) return "border-(--accent)! text-(--accent)!"
    if (isInBatch(nft, "delist")) return "border-[#c19137]! text-[#c19137]!"
    if (isInBatch(nft, "approve")) return "border-white text-white"
    if (isInBatch(nft, "buy")) return "border-(--accent)! text-(--accent)!"
    if (isInBatch(nft, "bid")) return "border-[#c19137]! text-[#c19137]!"
    return ""
  }

  const handleHoverBid = () => {
    if (address?.toLowerCase() == token.owner_wallet && !!token.topBid) {
      setBidHovered(true)
    }
  }

  // Step 1: read the exact on-chain quote and show it (AcceptBidConfirm).
  const handleAcceptBid = async () => {
    if (!token.topBid || !address) return

    try {
      assertWalletChain(connectedChainId, token.chain_id)
    } catch (error) {
      alert(chainGuardErrorMessage(error))
      return
    }

    const bid = token.topBid
    const collection = token.collection_address as Address
    try {
      const quote =
        bid.kind === "collection"
          ? await quoteCollectionBid({ collection, bidder: bid.bidder_wallet, tokenIds: [BigInt(token.token_id)], shownPricePerItem: BigInt(bid.price) })
          : await quoteTokenBid({ collection, tokenId: BigInt(token.token_id), bidder: bid.bidder_wallet, shownPrice: BigInt(bid.price) })
      setPendingQuote(quote)
    } catch (e) {
      console.error("Error quoting bid:", e)
      alert(contractErrorMessage(e, "Could not read this bid on-chain. Try again."))
    }
  }

  // Step 2: the seller confirmed exactly this quote.
  const handleConfirmAccept = async (quote: AcceptQuote) => {
    if (!address) return
    const collection = token.collection_address as Address
    let hash: `0x${string}` | undefined
    setAccepting(true)

    try {
      assertWalletChain(connectedChainId, token.chain_id)
      await ensureApproval(collection, address)

      hash = quote.kind === "collection" ? await acceptCollectionBid(quote) : await acceptTokenBid(quote)
      setPendingQuote(null)

      addTx({ hash, label: "Accepting bid...", status: "loading" })

      await waitForTxConfirmation(publicClient, hash)

      updateTx(hash, { label: "Bid accepted successfully!", status: "success" })
      setTimeout(() => removeTx(hash!), 5000)

      removeFromBatch(token, "list")
      removeFromBatch(token, "delist")
      onBidAccepted?.(token)
    } catch (e) {
      console.error("Error accepting bid:", e)
      const message = contractErrorMessage(e)
      if (hash) {
        updateTx(hash, { label: message, status: "error" })
        setTimeout(() => removeTx(hash!), 6000)
      } else if (!isUserRejection(e)) {
        alert(message)
      }
    } finally {
      setAccepting(false)
    }
  }

  const listingPrice = token.price ?? token.active_listing?.price
  return (
    <motion.div
      key={`${token.chain_id}-${token.collection_address}-${token.token_id}`}
      initial={{ filter: "blur(5px)", opacity: 0.3 }}
      animate={{ filter: "blur(0px)", opacity: 1 }}
      transition={{ duration: 0.2, delay: Math.min(index ?? 0, 8) * 0.025 }}
      className={`
                         nft relative transition-colors flex flex-col justify-between 
                        ${hovered === `${token.chain_id}-${token.collection_address}-${token.token_id}` ? "border-(--stone)!" : ""}
                        ${getBorderClass(token)}
                      `}
    >
      <div className="flex flex-col h-full">
        <div
          className="nft-art relative w-full aspect-square cursor-pointer overflow-hidden"
          onMouseEnter={() => setHovered(`${token.chain_id}-${token.collection_address}-${token.token_id}`)}
          onMouseLeave={() => setHovered(null)}
          onClick={(e) => handleNFTClick(token, e)}
        >
          {getBadgeLabel(token) && (
            <div
              className={`
        absolute left-3 top-3 z-10
        bg-(--bg-secondary) rounded text-xs border px-2 py-1
        font-bold shadow-lg
        ${getBadgeClass(token)}
      `}
            >
              {getBadgeLabel(token)}
            </div>
          )}

          <IpfsImage src={token.image_url} alt={token.metadata?.name || token.name || "NFT"} className="w-full h-full object-cover transition-transform duration-300 motion-safe:hover:scale-105" />
        </div>
        <div className="transition-opacity flex flex-col w-full flex-1">
          <div className="flex flex-col     w-full justify-between lg:text-sm text-xs">
            <div className="flex flex-col gap-1 items-start px-2 pt-3 break-all">
              <Link href={`/collection/${token.collection_address}/${token.token_id}`} onClick={(e) => e.stopPropagation()} className="block max-w-full truncate font-semibold hover:text-(--accent)">
                <span>
                  {token.name || token.metadata?.name || `#${token.token_id}`}
                </span>
              </Link>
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
              <div className="flex flex-row gap-2" onMouseEnter={handleHoverBid} onMouseLeave={() => setBidHovered(false)}>
                <span>Top bid:</span>
                <span className="flex gap-2 items-center">
                  {token.topBid && formatWei(token.topBid.price, 18)}
                  {token.topBid && <NativeSymbol />}
                  {!token.topBid && "-"}
                </span>
                {bidHovered && (
                  <div className="w-full p-1 absolute top-0 left-0  flex items-center card">
                    <button onClick={handleAcceptBid} className="w-full rounded p-1 ">
                      Accept bid
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <AcceptBidConfirm quote={pendingQuote} busy={accepting} onConfirm={handleConfirmAccept} onCancel={() => setPendingQuote(null)} />
    </motion.div>
  )
}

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
