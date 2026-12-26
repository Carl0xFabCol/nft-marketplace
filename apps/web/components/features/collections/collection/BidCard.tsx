"use client"

import { useState } from "react"
import { FaGavel, FaTrash } from "react-icons/fa"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { nativeCurrency } from "@/lib/chains"
import { RiNftFill } from "react-icons/ri"
import { useBidToken, useBidTokenBatch } from "@/hooks/useBidActions"
import { useTx } from "@/app/context/TxContext"
import { BatchNFT } from "@/types/user.types"
import { useChainReader } from "@/hooks/useChainReader"
import { useWallet } from "@/hooks/useWallet"
import { assertWalletChain, chainGuardErrorMessage } from "@/lib/chainGuard"
import ExpirationPicker from "@/components/ui/ExpirationPicker"
import { Modal } from "@/components/ui/Modal"
import { IpfsImage } from "@/components/features/nft/IpfsImage"
import { dateToEpochSeconds } from "@/lib/dates"
import { waitForTxConfirmation } from "@/lib/tx"
import { formatWei, parseEtherInput } from "@/lib/wei"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"

interface BidItemWithPrice extends BatchNFT {
  expiresAt?: Date
  priceInput?: string
  bidPrice?: bigint
}

interface BidCardProps {
  items: BatchNFT[]
  collectionAddress: string
  chainId: number
  collectionName?: string | null
  onClose: () => void
  onSuccess?: () => void
  onRemoveItem: (item: BatchNFT) => void
}

export function BidCard({ items, collectionAddress, chainId, collectionName, onClose, onSuccess, onRemoveItem }: BidCardProps) {
  const [priceAll, setPriceAll] = useState<string>("")
  const [formError, setFormError] = useState<string | null>(null)
  const [bidItems, setBidItems] = useState<BidItemWithPrice[]>(items.map((item) => ({ ...item, priceInput: "", bidPrice: BigInt(0) })))

  const { bidToken } = useBidToken(chainId)
  const publicClient = useChainReader({ chainId })
  const { bidTokenBatch } = useBidTokenBatch(chainId)
  const { chainId: connectedChainId } = useWallet()
  const { addTx, removeTx, updateTx } = useTx()

  const [prevItems, setPrevItems] = useState(items)
  if (items !== prevItems) {
    setPrevItems(items)
    setBidItems(items.map((item) => ({ ...item, priceInput: "", bidPrice: BigInt(0) })))
  }

  // Total value needed across all bids
  const totalValue = bidItems.reduce((total, item) => {
    return total + (item.bidPrice || BigInt(0))
  }, BigInt(0))

  const handleBid = async () => {
    const validItems = bidItems.filter((item) => item.bidPrice && item.bidPrice > BigInt(0))

    if (!validItems.length) {
      alert("Please set bid prices for all items")
      return
    }

    setFormError(null)
    try {
      assertWalletChain(connectedChainId, chainId)
    } catch (error) {
      setFormError(chainGuardErrorMessage(error))
      return
    }

    let hash: `0x${string}` | undefined
    try {
      if (validItems.length > 1) {
        // Bid batch
        const tokenIds = validItems.map((item) => BigInt(item.token_id))
        const prices = validItems.map((item) => item.bidPrice as bigint)
        const expiresAts = validItems.map((item) => dateToEpochSeconds(item.expiresAt))
        const totalVal = prices.reduce((sum, price) => sum + price, BigInt(0))

        hash = await bidTokenBatch(collectionAddress as `0x${string}`, tokenIds, prices, totalVal, expiresAts)
        addTx({
          hash,
          status: "loading",
          label: `Placing ${validItems.length} bids...`,
        })
      } else {
        // Bid individual
        const item = validItems[0]
        hash = await bidToken(collectionAddress as `0x${string}`, BigInt(item.token_id), item.bidPrice as bigint, dateToEpochSeconds(item.expiresAt))
        addTx({
          hash,
          status: "loading",
          label: "Placing bid...",
        })
      }

      await waitForTxConfirmation(publicClient, hash)
      updateTx(hash, {
        status: "success",
        label: validItems.length > 1 ? `${validItems.length} bids placed!` : "Bid placed!",
      })

      setTimeout(() => removeTx(hash!), 5000)
      onSuccess?.()
      onClose()
    } catch (error) {
      console.error("Bid error:", error)
      const message = contractErrorMessage(error)
      if (hash) {
        updateTx(hash, { status: "error", label: message })
        setTimeout(() => removeTx(hash!), 6000)
      } else if (!isUserRejection(error)) {
        setFormError(message)
      }
    }
  }

  // Update the price of a single item
  const updateItemPrice = (tokenId: string, value: string) => {
    if (!/^\d*\.?\d*$/.test(value)) return

    const bidPrice = parseEtherInput(value)

    setBidItems((prev) => prev.map((item) => (item.token_id === tokenId ? { ...item, priceInput: value, bidPrice } : item)))
  }

  const updateItemExpirationDate = (tokenId: string, collection: string, expiresAt: Date) => {
    setBidItems((prev) => prev.map((item) => (item.token_id === tokenId && item.collection_address.toLowerCase() === collection.toLowerCase() ? { ...item, expiresAt: expiresAt } : item)))
  }

  // Update the price of all items
  const updateAllPrices = (value: string) => {
    if (!/^\d*\.?\d*$/.test(value)) return

    const bidPrice = parseEtherInput(value)

    setPriceAll(value)
    setBidItems((prev) =>
      prev.map((item) => ({
        ...item,
        priceInput: value,
        bidPrice,
      })),
    )
  }

  const canBid = bidItems.some((item) => item.bidPrice && item.bidPrice > BigInt(0))

  return (
    <Modal
      id="bid-card"
      onClose={onClose}
      title="Bid items"
      icon={<FaGavel className="text-3xl" />}
      panelClassName="min-w-[70%] max-w-[90%] max-h-[80vh]"
    >
          {/* Table header */}
          <div className="flex justify-between px-6 py-3 font-bold ">
            <div className="flex-2">
              <span>Token</span>
            </div>
            <div className="flex-1 text-center">
              <span>Listed Price</span>
            </div>
            <div className="flex-1 text-center">
              <span>Your Offer</span>
            </div>
            <div className="flex-1 text-center">
              <span>Expires at</span>
            </div>
            <div className="flex-[0.2]" />
          </div>

          {/* Items list - scrollable */}
          <div className="overflow-y-auto max-h-[50vh]">
            {bidItems.map((item) => (
              <div key={`${item.chain_id}-${item.collection_address}-${item.token_id}`} className="flex justify-between items-center p-6 ">
                {/* Token info */}
                <div className="flex flex-2 items-center gap-4">
                  <div className="w-13 rounded-xl overflow-hidden">{item.image_url ? <IpfsImage src={item.image_url} alt={`#${item.token_id}`} className="w-full h-full object-cover" /> : <RiNftFill className="text-2xl opacity-75" />}</div>

                  <div className="flex flex-col items-start">
                    <span className="font-bold">#{item.token_id}</span>
                    <span className="text-sm opacity-65">{collectionName || item.name || "Unknown"}</span>
                  </div>
                </div>

                {/* Listed price */}
                <div className="flex flex-1 justify-center items-center gap-2">
                  {item.price ? (
                    <>
                      <span>{formatWei(item.price)}</span>
                      <NativeSymbol />
                    </>
                  ) : (
                    <span className="opacity-50">-</span>
                  )}
                </div>

                {/* Bid price input */}
                <div className="flex flex-1 justify-center">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={item.priceInput ?? ""}
                    onChange={(e) => updateItemPrice(item.token_id, e.target.value)}
                    className="rounded p-2 text-sm w-[60%]"
                    placeholder={`0.00 ${nativeCurrency(chainId).symbol}`}
                  />
                </div>

                <div className="flex flex-1">
                  <ExpirationPicker onChange={(date: Date) => updateItemExpirationDate(item.token_id, item.collection_address, date)} />
                </div>

                {/* Remove button */}
                <div className="flex flex-[0.2] justify-center">
                  <button onClick={() => onRemoveItem(item)} className="p-2 bg-transparent! hover:text-red-700 transition-colors text-(--text)!">
                    <FaTrash />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="p-4 flex items-center justify-between border-t border-(--text)/20 bg-(--bg)/50">
            {formError && <p className="text-sm text-red-700">{formError}</p>}
            <div className="flex items-center gap-4">
              <span className="text-xl font-bold ">Total balance needed: </span>
              <div className="flex items-center gap-2 text-xl">
                <span>{formatWei(totalValue)}</span>
                <NativeSymbol />
              </div>
            </div>
            {/* Set all price */}
            <div className="flex gap-4">
              <div className="flex  ">
                <div className="flex gap-2 items-center">
                  <span className="text-sm">Set all to:</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceAll}
                    onChange={(e) => updateAllPrices(e.target.value)}
                    className="text-sm rounded w-32 p-2 border border-(--text)/20"
                    placeholder={`0.00 ${nativeCurrency(chainId).symbol}`}
                  />
                </div>
              </div>

              <button
                onClick={handleBid}
                disabled={!canBid}
                className={`
                rounded flex items-center py-3 px-8 gap-3 font-bold
                ${canBid ? "bg-(--accent) text-(--bg-secondary) hover:opacity-90" : "bg-(--accent)/30 text-(--text)/50 cursor-not-allowed"}
              `}
              >
                <span>BID</span>
                <span>{bidItems.length}</span>
                <span>{bidItems.length === 1 ? "ITEM" : "ITEMS"}</span>
              </button>
            </div>
          </div>
    </Modal>
  )
}
