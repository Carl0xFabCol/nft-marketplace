"use client"

import { useState, useMemo } from "react"
import { Address, erc721Abi, parseEther } from "viem"
import { useConnection, useWriteContract, useReadContracts, usePublicClient } from "wagmi"
import { FaTrash } from "react-icons/fa"
import { NativeSymbol } from "@/components/ui/NativeSymbol"
import { nativeCurrency } from "@/lib/chains"
import { MdOutlineLocalOffer } from "react-icons/md"
import { RiNftFill } from "react-icons/ri"
import { useContractAddresses } from "@/hooks/useContractAddresses"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import { MarketplaceABI } from "@/lib/abi"
import { chainGuardErrorMessage } from "@/lib/chainGuard"
import { EnrichedUserNFT, UserListing, Collection, UserNFT } from "@/types/user.types"
import { BatchType } from "@/hooks/useBatchOperations"
import { useMarketplaceInfo } from "@/hooks/useMarketplaceReads"
import { useTx } from "@/app/context/TxContext"
import { saveBatchListingToDB } from "@/actions/listings/createBatch"
import { NOT_INDEXED_FINAL_MESSAGE, NOT_INDEXED_MESSAGE, retryOptimisticListing } from "@/lib/optimisticListing"
import { failListingsByTxHash } from "@/actions/listings/failBatch"
import ExpirationPicker from "@/components/ui/ExpirationPicker"
import { Modal } from "@/components/ui/Modal"
import { dateToEpochSeconds } from "@/lib/dates"
import { waitForTxConfirmation } from "@/lib/tx"
import { formatWei, percentOf } from "@/lib/wei"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"

interface ListItemWithPrice extends EnrichedUserNFT {
  price?: bigint
  priceInput?: string
  expiresAt?: Date
}

export interface ListableItem {
  collection_address: Address
  token_id: string
  chain_id: number
  price?: bigint
}

interface UserListCardProps {
  items: EnrichedUserNFT[]
  chainId: number
  collections: Collection[]
  listings: UserListing[]
  onClose: () => void
  onSuccess?: () => void
  /** Called right after the tx is sent — optimistic local patch (instant UX). */
  onOptimisticList?: (items: ListableItem[]) => void
  /** Called when the tx fails — revert the optimistic patch. */
  onOptimisticListFail?: (items: ListableItem[]) => void
  removeFromBatch: (token: UserNFT, batch: BatchType) => void
}

export function UserListCard({ items, chainId, collections, listings, onClose, onSuccess, onOptimisticList, onOptimisticListFail, removeFromBatch }: UserListCardProps) {
  const [priceAll, setPriceAll] = useState<string>("")
  const [listItems, setListItems] = useState<ListItemWithPrice[]>(items)
  const [formError, setFormError] = useState<string | null>(null)
  const { addTx, removeTx, updateTx } = useTx()
  const info = useMarketplaceInfo(chainId)
  const { address } = useConnection()
  const { MARKETPLACE_CONTRACT_ADDRESS } = useContractAddresses(chainId)
  const guardWrite = useWriteGuard(chainId)

  const [prevItems, setPrevItems] = useState(items)
  if (items !== prevItems) {
    setPrevItems(items)
    setListItems(items)
  }

  const { writeContractAsync } = useWriteContract()
  const publicClient = usePublicClient({ chainId })

  const { data: names } = useReadContracts({
    contracts: collections.map((col) => ({
      address: col.contract_address,
      abi: erc721Abi,
      functionName: "name",
    })),
    chainId,
    query: {
      enabled: Boolean(collections.length),
    },
  })

  const { data: colsData } = useReadContracts({
    contracts: collections.map((col) => ({
      address: MARKETPLACE_CONTRACT_ADDRESS as Address,
      abi: MarketplaceABI,
      functionName: "collections",
      args: [col.contract_address as Address],
    })),
    chainId,
    query: {
      enabled: Boolean(collections.length) && !!MARKETPLACE_CONTRACT_ADDRESS,
    },
  } as never)

  type CollectionInfo = {
    royaltyReceiver: Address
    royaltyFee: number
    totalVolume: bigint
    totalSales: number
    isVerified: boolean
    exists: boolean
  }

  const floors = useMemo<Record<string, bigint>>(() => {
    if (!listings?.length) return {}

    const map: Record<string, bigint> = {}

    for (const listing of listings) {
      const col = listing.collection_address.toLowerCase()
      const price = BigInt(listing.price)

      if (!map[col] || price < map[col]) {
        map[col] = price
      }
    }

    return map
  }, [listings])

  // Estimate only (bigint, floor like the contracts): the listing snapshots the
  // royalty at listing time and the sale charges min(listing fee, current fee).
  const { totalEstimated, totalMarketplaceFee, totalRoyalties } = useMemo(() => {
    let marketplaceFee = BigInt(0)
    let royaltyFee = BigInt(0)
    let estimated = BigInt(0)

    if (colsData && info) {
      listItems.forEach((item) => {
        if (!item.price || item.price === BigInt(0)) return

        const colIndex = collections.findIndex((col) => col.contract_address.toLowerCase() === item.collection_address.toLowerCase())
        if (colIndex === -1 || !colsData[colIndex]) return

        const colData = colsData[colIndex].result as unknown as CollectionInfo
        const price = item.price
        const itemRoyalty = (price * BigInt(colData.royaltyFee)) / BigInt(10000)
        const itemMarketplaceFee = info.marketplaceFee === undefined ? BigInt(0) : (price * BigInt(info.marketplaceFee)) / BigInt(10000)

        marketplaceFee += itemMarketplaceFee
        royaltyFee += itemRoyalty
        estimated += price - itemRoyalty - itemMarketplaceFee
      })
    }

    return { totalEstimated: estimated, totalMarketplaceFee: marketplaceFee, totalRoyalties: royaltyFee }
  }, [colsData, listItems, info, collections])

  const handleList = async () => {
    const validItems = listItems.filter((i) => i.price && i.price > BigInt(0))
    if (!validItems.length) return

    setFormError(null)
    if (!address) {
      setFormError("Connect a wallet to list items.")
      return
    }

    let marketplace: Address
    try {
      marketplace = guardWrite().MARKETPLACE
    } catch (error) {
      setFormError(chainGuardErrorMessage(error))
      return
    }

    const seller = address.toLowerCase() as Address
    let txHash: `0x${string}` | undefined
    try {
      const collections = validItems.map((i) => i.collection_address as Address)
      const tokenIds = validItems.map((i) => i.token_id.toString())
      const prices = validItems.map((i) => i.price!.toString())
      const expiresAts = validItems.map((i) => dateToEpochSeconds(i.expiresAt).toString())

      txHash = await writeContractAsync({
        address: marketplace,
        abi: MarketplaceABI,
        functionName: "createListingBatch",
        args: [collections, tokenIds.map(BigInt), prices.map(BigInt), expiresAts.map(BigInt)],
        chainId,
      })
      const hash = txHash

      // Optimistic local patch: the listed items render as listed immediately,
      // before the server-action insert / realtime round-trip.
      onOptimisticList?.(validItems)

      addTx({
        hash,
        status: "loading",
        label: `Listing ${validItems.length} items...`,
      })

      const payload = { txHash: hash, collections, tokenIds, prices, seller, chainId, expiresAts }
      const saved = await saveBatchListingToDB(payload)

      await waitForTxConfirmation(publicClient, hash)

      if (saved.success) {
        updateTx(hash, { status: "success", label: "Listed!" })
        setTimeout(() => removeTx(hash), 3000)
      } else {
        // 23503 listings_nft_fk: the listing IS on-chain (tx confirmed); only
        // the optimistic DB row waits for the indexer's nfts row. Not a
        // failure: keep the optimistic UI, retry in the background (the RPC is
        // idempotent), and the indexer writes the listing regardless.
        updateTx(hash, { status: "success", label: NOT_INDEXED_MESSAGE })
        void retryOptimisticListing(() => saveBatchListingToDB(payload)).then((outcome) => {
          updateTx(hash, { status: "success", label: outcome === "saved" ? "Listed!" : NOT_INDEXED_FINAL_MESSAGE })
          setTimeout(() => removeTx(hash), outcome === "saved" ? 3000 : 8000)
        })
      }

      onSuccess?.()
    } catch (err) {
      console.error("Listing error:", err)
      const hash = txHash ?? (err as { hash?: `0x${string}` })?.hash
      const message = contractErrorMessage(err, "Listing failed.")
      if (hash) {
        updateTx(hash, { status: "error", label: message })
        setTimeout(() => removeTx(hash), 5000)
      } else if (!isUserRejection(err)) {
        setFormError(message)
      }

      // Revert the optimistic patch and kill any stale `pending` DB rows so a
      // reverted listing doesn't linger forever.
      onOptimisticListFail?.(validItems)
      if (hash) {
        failListingsByTxHash(hash, chainId).catch((e) => console.error("Failed to fail listings:", e))
      }
    }
  }

  const isSameItem = (a: ListableItem, b: ListableItem) =>
    a.token_id === b.token_id && a.chain_id === b.chain_id && a.collection_address.toLowerCase() === b.collection_address.toLowerCase()

  const updateItemExpirationDate = (target: ListItemWithPrice, expiresAt: Date) => {
    setListItems((prev) => prev.map((item) => (isSameItem(item, target) ? { ...item, expiresAt } : item)))
  }

  const updateItemPrice = (target: ListItemWithPrice, value: string) => {
    if (!/^\d*\.?\d*$/.test(value)) return

    const wei = value === "" ? BigInt(0) : parseEther(value)

    setListItems((prev) => prev.map((item) => (isSameItem(item, target) ? { ...item, priceInput: value, price: wei } : item)))
  }

  const updateAllPrices = (value: string) => {
    if (!/^\d*\.?\d*$/.test(value)) return

    const wei = value === "" ? BigInt(0) : parseEther(value)

    setPriceAll(value)

    setListItems((prev) =>
      prev.map((item) => ({
        ...item,
        priceInput: value,
        price: wei,
      })),
    )
  }

  const removeListItem = (item: ListItemWithPrice) => {
    removeFromBatch(item, "list")
  }

  const getCollectionName = (collectionAddress: string): string => {
    const colIndex = collections.findIndex((col) => col.contract_address.toLowerCase() === collectionAddress.toLowerCase())

    if (colIndex === -1 || !names?.[colIndex]) return "Unknown"

    return String(names[colIndex].result) || "Unknown"
  }

  const getCollectionData = (collectionAddress: string): CollectionInfo | null => {
    const colIndex = collections.findIndex((col) => col.contract_address.toLowerCase() === collectionAddress.toLowerCase())

    if (colIndex === -1 || !colsData?.[colIndex]) return null

    return colsData[colIndex].result as unknown as CollectionInfo
  }

  const canList = listItems.some((item) => item.price && item.price > BigInt(0))

  return (
    <Modal
      id="list-card"
      onClose={onClose}
      title="List items"
      icon={<MdOutlineLocalOffer className="text-3xl" />}
      panelClassName="min-w-[80%] max-h-[75vh]"
      backdropClassName="fixed bg-black/50 justify-center items-center flex backdrop-blur-sm pt-10 h-full w-full left-0 top-0 z-50"
    >
      {/* Table header */}
      <div className="flex w-full justify-between px-6 font-bold  py-3">
        <div className="flex flex-2 gap-2 items-center">
          <span>{listItems.length} items</span>
        </div>
        <div className="flex flex-1 gap-2 items-center">
          <span>Floor</span>
        </div>
        <div className="flex flex-1 gap-2 items-center">
          <span>Royalty</span>
        </div>
        <div className="flex flex-1 gap-2 items-center">
          <span>Price</span>
        </div>
        <div className="flex flex-1 gap-2 items-center">
          <span>Expires At</span>
        </div>
        <div className="flex flex-[0.2] gap-2 items-center" />
      </div>

      {/* Items list - scrollable */}
      <div className="flex flex-col w-full overflow-y-auto max-h-[50vh]">
        {listItems.map((item) => {
          const floor = floors[item.collection_address.toLowerCase()]
          const collectionName = getCollectionName(item.collection_address)
          const colData = getCollectionData(item.collection_address)
          const royaltyPercent = colData ? Number(colData.royaltyFee) / 100 : 0
          const royaltyAmount = item.price && colData ? (item.price * BigInt(colData.royaltyFee)) / BigInt(10000) : BigInt(0)

          return (
            <div className="flex items-center px-6 justify-between w-full py-6 " key={`${item.chain_id}-${item.collection_address}-${item.token_id}`}>
              {/* NFT info */}
              <div className="flex flex-2 items-center gap-3">
                <RiNftFill className="text-xl opacity-75" />
                <div className="flex flex-col items-start">
                  <span className="font-bold">#{item.token_id}</span>
                  <span className="text-sm opacity-65">{collectionName}</span>
                </div>
              </div>

              {/* Floor */}
              <div className="flex gap-2 items-center flex-1">
                <div className="flex gap-1 items-center">
                  <span>{floor ? formatWei(floor) : "-"}</span>
                  {floor && <NativeSymbol className="text-sm" />}
                </div>
              </div>

              {/* Royalty */}
              <div className="flex-1 flex items-center gap-2">
                <span className="flex items-center gap-1">
                  {royaltyAmount > BigInt(0) ? formatWei(royaltyAmount) : "-"}
                  {royaltyAmount > BigInt(0) && <NativeSymbol className="text-sm" />}
                </span>
                <span className="text-sm opacity-65">({royaltyPercent ? `${royaltyPercent}%` : "-%"})</span>
              </div>

              {/* Price input */}
              <div className="flex flex-1">
                <div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={item.priceInput ?? ""}
                    onChange={(e) => updateItemPrice(item, e.target.value)}
                    className="rounded flex-1 p-3 text-sm w-[80%]"
                    placeholder={`0.00 ${nativeCurrency(chainId).symbol}`}
                  />
                </div>
              </div>

              {/* Expiration date input */}

              <div className="flex flex-1">
                <ExpirationPicker onChange={(date: Date) => updateItemExpirationDate(item, date)} />
              </div>

              {/* Remove button */}
              <div className="flex flex-[0.2] justify-center gap-2 items-center">
                <button onClick={() => removeListItem(item)} className="p-2 bg-transparent! text-(--text)! hover:opacity-75">
                  <FaTrash className="opacity-75" />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Footer - Summary and List button */}
      <div className="w-full flex flex-col border-t border-(--text)/20 p-4 bg-(--bg)/50">
        <div className="flex justify-between items-center">
          <div className="flex flex-col gap-2">
            {/* Total estimated */}
            <div className="flex items-center gap-4">
              <span className="font-bold text-xl">Total estimated:</span>
              <div className="flex gap-2 items-center text-xl">
                <span>{formatWei(totalEstimated)}</span>
                <NativeSymbol />
              </div>
            </div>

            {/* Fees breakdown */}
            <div className="flex items-center gap-4 text-sm opacity-75">
              {/* Royalties */}
              <div className="flex items-center gap-2">
                <span className="font-bold">Royalties:</span>
                <div className="flex gap-2 items-center">
                  <span>{formatWei(totalRoyalties)}</span>
                  <span>
                    ({percentOf(totalRoyalties, totalEstimated + totalMarketplaceFee + totalRoyalties)}
                    %)
                  </span>
                </div>
              </div>

              {/* Marketplace fee */}
              <div className="flex items-center gap-2">
                <span className="font-bold">Marketplace:</span>
                <div className="flex gap-2 items-center">
                  <span>{formatWei(totalMarketplaceFee)}</span>
                  <span>
                    ({percentOf(totalMarketplaceFee, totalEstimated + totalMarketplaceFee + totalRoyalties)}
                    %)
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-2 items-end">
            {formError && <p className="text-sm text-red-500">{formError}</p>}
            <div className="flex gap-4 items-center justify-end">
            {/* Set all price */}
            <div className=" flex ">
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

            {/* List button */}
            <button
              onClick={handleList}
              disabled={!canList}
              className={`
                  px-8 py-3 rounded flex gap-2 items-center font-bold
                  ${canList ? "bg-(--accent) text-(--bg-secondary) hover:opacity-90" : "bg-(--accent)/30 text-(--text)/50 cursor-not-allowed"}
                `}
            >
              <span>List</span>
              <span>{listItems.length}</span>
              <span>items</span>
            </button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
