"use client"

import { useState } from "react"
import type { Address } from "viem"
import { useChainReader } from "@/hooks/useChainReader"
import { useWallet } from "@/hooks/useWallet"
import { useTx } from "@/app/context/TxContext"
import { useAcceptCollectionBid, useAcceptTokenBid } from "@/hooks/useBidActions"
import { useEnsureApproval } from "@/hooks/useEnsureApproval"
import { AcceptBidConfirm } from "@/components/features/nft/AcceptBidConfirm"
import type { AcceptQuote } from "@/lib/bidAcceptance"
import { assertWalletChain, chainGuardErrorMessage } from "@/lib/chainGuard"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"
import { waitForTxConfirmation } from "@/lib/tx"
import type { EnrichedUserNFT } from "@/types/user.types"

interface Props {
  token: EnrichedUserNFT
  visible: boolean
  onAccepted?: (token: EnrichedUserNFT) => void
}

/** The "Accept bid" button of a card, over its top bid, and the confirmation it opens. */
export default function AcceptTopBid({ token, visible, onAccepted }: Props) {
  const { address, chainId: connectedChainId } = useWallet()
  const publicClient = useChainReader({ chainId: token.chain_id })
  const { quoteTokenBid, acceptTokenBid } = useAcceptTokenBid(token.chain_id)
  const { quoteCollectionBid, acceptCollectionBid } = useAcceptCollectionBid(token.chain_id)
  const [pendingQuote, setPendingQuote] = useState<AcceptQuote | null>(null)
  const [accepting, setAccepting] = useState(false)
  const { ensureApproval } = useEnsureApproval(token.chain_id)
  const { addTx, removeTx, updateTx } = useTx()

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

      onAccepted?.(token)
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

  return (
    <>
      {visible && (
        <div className="w-full p-1 absolute top-0 left-0  flex items-center card">
          <button onClick={handleAcceptBid} className="w-full rounded p-1 ">
            Accept bid
          </button>
        </div>
      )}
      <AcceptBidConfirm quote={pendingQuote} busy={accepting} onConfirm={handleConfirmAccept} onCancel={() => setPendingQuote(null)} />
    </>
  )
}
