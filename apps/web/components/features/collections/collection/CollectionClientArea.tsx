"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { AnimatePresence } from "framer-motion"
import { FaGavel, FaSearch } from "react-icons/fa"
import { HiOutlineCollection } from "react-icons/hi"
import { IoIosArrowDown } from "react-icons/io"
import { useAccount } from "wagmi"
import { erc721Abi, Address } from "viem"
import { useReadContract } from "wagmi"
import { NFTCard, NftCardSkeletons } from "@/components/features/nft/NftCard"
import { EmptyState } from "@/components/ui/EmptyState"
import CollectionBids from "./CollectionBids"
import { BuyCard } from "./BuyCard"
import { BidCard } from "./BidCard"
import { ColBidCard } from "./ColBidCard"
import { useBatchOperations } from "@/hooks/useBatchOperations"
import { useRealtimeListings } from "@/hooks/useRealtimeListings"
import { upsertListingIntoNfts, deactivateListingInNfts } from "@/lib/listingMerge"
import { SortBy, SortDir } from "@/lib/constants"
import { NFTService } from "@/services/nft.service"
import { EnrichedUserNFT, UserCollectionBid, UserListing } from "@/types/user.types"

interface CollectionClientAreaProps {
  colAddress: Address
  chainId: number
  collectionBids: UserCollectionBid[]
  initialNftsData: {
    nfts: EnrichedUserNFT[]
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
  }
  initialFloorPrice: string
}

export default function CollectionClientArea({ colAddress, chainId, collectionBids, initialNftsData, initialFloorPrice }: CollectionClientAreaProps) {
  const [showColBidCard, setShowColBidCard] = useState(false)
  const [showBidCard, setShowBidCard] = useState(false)
  const [showBuyCard, setShowBuyCard] = useState(false)
  const [collectionCard, setCollectionCard] = useState<"items" | "bids">("items")
  const [sortBy, setSortBy] = useState<SortBy>("price")
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [searchQuery, setSearchQuery] = useState("")
  const [nfts, setNfts] = useState(initialNftsData.nfts)
  const [onlyListed, setOnlyListed] = useState(false)
  const [currentPage, setCurrentPage] = useState(initialNftsData.page)
  const [isLoading, setIsLoading] = useState(false)
  const [hasMore, setHasMore] = useState(initialNftsData.hasMore)

  // ─── Realtime: reflect indexer writes (sale, delist, price change) live ───
  const handleUpsertListing = useCallback((listing: UserListing) => {
    setNfts((prev) => upsertListingIntoNfts(prev, listing))
  }, [])

  const handleDeactivateListing = useCallback((listing: UserListing) => {
    setNfts((prev) => deactivateListingInNfts(prev, listing))
  }, [])

  useRealtimeListings({
    collectionAddress: colAddress,
    chainId,
    onUpsert: handleUpsertListing,
    onDeactivate: handleDeactivateListing,
  })

  // Use useAccount instead of useConnection (the correct wagmi v2 hook)
  const { address } = useAccount()
  const abortControllerRef = useRef<AbortController | null>(null)
  const observerRef = useRef<HTMLDivElement | null>(null)
  const isFirstRender = useRef(true)

  const batchOps = useBatchOperations()

  const { data: colName } = useReadContract({
    address: colAddress,
    abi: erc721Abi,
    functionName: "name",
    chainId,
  })

  // floor_price comes from the server — only recompute when filters change and
  // the server doesn't have the updated value yet (edge case). For the normal
  // case we use the DB value that the trigger keeps up to date.
  const floorPrice = useMemo(() => {
    // If NFTs are loaded with listings, compute from them to reflect the
    // current page state (may differ right after a recent sale).
    const prices = nfts.map((nft) => (nft.active_listing?.price ? BigInt(nft.active_listing.price) : null)).filter((p): p is bigint => p !== null)

    if (!prices.length) return BigInt(initialFloorPrice)
    return prices.reduce((min, price) => (price < min ? price : min))
  }, [nfts, initialFloorPrice])

  const updateNFTAfterBuy = useCallback(
    (tokenIds: string[]) => {
      batchOps.clearAllBatches()
      setNfts((prev) => prev.map((nft) => (tokenIds.includes(nft.token_id.toString()) ? { ...nft, active_listing: null, owner_wallet: address ?? nft.owner_wallet } : nft)))
    },
    [address, batchOps],
  )

  // First page load — only when filters change, NOT on the initial mount,
  // because initialNftsData already carries the first page from the server.
  const loadFirstPage = useCallback(async () => {
    abortControllerRef.current?.abort()
    setIsLoading(true)

    try {
      const data = await NFTService.getCollectionNFTs(colAddress, {
        chainId,
        page: 1,
        limit: 24,
        onlyListed,
        sortBy,
        sortDir,
      })

      setNfts(data.nfts)
      setCurrentPage(1)
      setHasMore(data.hasMore)
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      console.error("Error loading first page:", error)
    } finally {
      setIsLoading(false)
    }
  }, [colAddress, chainId, onlyListed, sortBy, sortDir])

  // Avoid the double fetch on the initial mount
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    loadFirstPage()
  }, [onlyListed, sortBy, sortDir, loadFirstPage])

  const loadMore = useCallback(async () => {
    if (isLoading || !hasMore) return

    abortControllerRef.current?.abort()
    abortControllerRef.current = new AbortController()
    setIsLoading(true)

    try {
      const nextPage = currentPage + 1
      const data = await NFTService.getCollectionNFTs(colAddress, {
        chainId,
        page: nextPage,
        limit: 24,
        onlyListed,
        sortBy,
        sortDir,
      })

      setNfts((prev) => {
        const existingIds = new Set(prev.map((nft) => `${nft.chain_id}:${nft.collection_address.toLowerCase()}-${nft.token_id}`))
        const newNfts = data.nfts.filter((nft) => !existingIds.has(`${nft.chain_id}:${nft.collection_address.toLowerCase()}-${nft.token_id}`))
        return [...prev, ...newNfts]
      })

      setCurrentPage(nextPage)
      setHasMore(data.hasMore)
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      console.error("Error loading more NFTs:", error)
    } finally {
      setIsLoading(false)
      abortControllerRef.current = null
    }
  }, [colAddress, chainId, currentPage, isLoading, hasMore, onlyListed, sortBy, sortDir])

  // Intersection Observer for infinite scroll
  useEffect(() => {
    const el = observerRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isLoading && hasMore) loadMore()
      },
      { rootMargin: "200px", threshold: 0.1 },
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, isLoading, hasMore])

  // Cleanup on unmount
  useEffect(() => {
    return () => abortControllerRef.current?.abort()
  }, [])

  // Local search filter (over the NFTs already loaded)
  const filteredNFTs = useMemo(() => {
    if (!searchQuery) return nfts
    const q = searchQuery.toLowerCase()
    return nfts.filter((nft) => nft.token_id.toString().includes(q) || nft.metadata?.name?.toLowerCase().includes(q) || nft.collection_address.toLowerCase() === q)
  }, [nfts, searchQuery])

  // Local re-sort only when a search is active
  // (without a search the server already returns sorted data)
  const sortedNFTs = useMemo(() => {
    if (!searchQuery) return filteredNFTs

    return [...filteredNFTs].sort((a, b) => {
      if (sortBy === "id") {
        const diff = BigInt(a.token_id) > BigInt(b.token_id) ? 1 : -1
        return sortDir === "asc" ? diff : -diff
      }

      const ap = a.active_listing?.price ? BigInt(a.active_listing.price) : null
      const bp = b.active_listing?.price ? BigInt(b.active_listing.price) : null
      if (ap === null && bp === null) return 0
      if (ap === null) return 1
      if (bp === null) return -1
      const diff = ap > bp ? 1 : ap < bp ? -1 : 0
      return sortDir === "asc" ? diff : -diff
    })
  }, [filteredNFTs, searchQuery, sortBy, sortDir])

  return (
    <div>
      <div className="flex flex-col">
        {/* Tabs */}
        <div className="flex items-center border-b border-(--text)/20">
          {(["items", "bids"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setCollectionCard(tab)}
              className={`
                bg-transparent! flex items-center gap-2 px-4 py-3 border-b-2 transition-all capitalize
                ${collectionCard === tab ? "text-(--accent)! border-(--accent)" : "border-transparent text-(--text)/50! hover:text-(--accent)/50!"}
              `}
            >
              {tab === "items" && <HiOutlineCollection />}
              {tab === "bids" && <FaGavel />}
              <span>{tab}</span>
            </button>
          ))}
        </div>

        {/* Controls */}
        {collectionCard === "items" && (
          <div className="tools-row flex flex-wrap w-full justify-between items-center py-4 gap-4">
            <div className="flex gap-4 items-center">
              <button
                onClick={() => setShowBuyCard(true)}
                disabled={!batchOps.buyBatch.length}
                className={`flex items-center py-1 gap-3 px-6 rounded border border-(--accent) ${batchOps.buyBatch.length ? "bg-(--accent) text-(--bg-secondary)" : "opacity-30 hover:opacity-30!"}`}
              >
                <span>Buy</span>
                <span>{batchOps.buyBatch.length}</span>
              </button>

              <button
                onClick={() => setShowBidCard(true)}
                disabled={!batchOps.bidBatch.length}
                className={`flex items-center py-1 gap-3 px-6 rounded border border-(--accent) ${batchOps.bidBatch.length ? "bg-(--accent) text-(--bg-secondary)" : "opacity-30 hover:opacity-30!"}`}
              >
                <FaGavel />
                <span>Bid</span>
                <span>{batchOps.bidBatch.length}</span>
              </button>

              <label className="flex items-center gap-2">
                <input type="checkbox" checked={onlyListed} onChange={(e) => setOnlyListed(e.target.checked)} className="w-4 h-4" />
                <span className="text-sm">Only listed</span>
              </label>

              <div className="flex items-center gap-4">
                {(["price", "id"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      if (sortBy === s) {
                        setSortDir((d) => (d === "asc" ? "desc" : "asc"))
                      } else {
                        setSortBy(s)
                        setSortDir("asc")
                      }
                    }}
                    className="py-1 bg-transparent! flex items-center gap-2 text-(--text)! capitalize"
                  >
                    <span className="text-sm">{s}</span>
                    <IoIosArrowDown className={`transition-transform ${sortBy !== s ? "opacity-50" : ""} ${sortBy === s && sortDir === "asc" ? "rotate-180" : ""}`} />
                  </button>
                ))}
              </div>

              <label className="flex gap-2 items-center px-3 py-1">
                <FaSearch className="opacity-65" />
                <input type="text" aria-label="Search NFTs" placeholder="Search NFTs" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="p-1 bg-transparent! w-full" />
              </label>
            </div>

            <button onClick={() => setShowColBidCard(true)} className="rounded px-5 py-1 flex items-center bg-(--accent) text-(--bg-secondary) gap-2 hover:opacity-90">
              <FaGavel />
              <span>Place collection bid</span>
            </button>
          </div>
        )}

        {/* Content */}
        {collectionCard === "items" && (
          <div>
            {!isLoading && !sortedNFTs.length && <EmptyState art="search">No items match these filters</EmptyState>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,165px),1fr))] gap-4 pb-4">
              <AnimatePresence>
                {sortedNFTs.map((nft) => (
                  <NFTCard
                    key={`${nft.chain_id}-${nft.collection_address}-${nft.token_id}`}
                    token={{
                      ...nft,
                      price: nft.active_listing?.price,
                      seller_wallet: nft.active_listing?.seller_wallet,
                      topBid: nft.topBid,
                    }}
                    batchOps={batchOps}
                  />
                ))}
              </AnimatePresence>
              {isLoading && (hasMore || !sortedNFTs.length) && <NftCardSkeletons count={12} />}
            </div>

            {hasMore && (
              <div ref={observerRef} role="status" className="h-10"><span className="sr-only">{isLoading && "Loading more"}</span></div>
            )}

            {!hasMore && nfts.length > 0 && <p className="text-center py-4 opacity-50">No more NFTs to load</p>}
          </div>
        )}

        {collectionCard === "bids" && <CollectionBids collectionBids={collectionBids} collectionAddress={colAddress} chainId={chainId} />}


      </div>

      {/* Modals */}
      <AnimatePresence>
        {showBuyCard && (
          <BuyCard
            items={batchOps.buyBatch}
            chainId={chainId}
            collectionName={colName as string}
            onClose={() => setShowBuyCard(false)}
            onSuccess={(tokenIds: string[]) => updateNFTAfterBuy(tokenIds)}
            onRemoveItem={(item) => batchOps.removeFromBatch(item, "buy")}
          />
        )}

        {showBidCard && (
          <BidCard
            items={batchOps.bidBatch}
            collectionAddress={colAddress}
            chainId={chainId}
            collectionName={colName as string}
            onClose={() => setShowBidCard(false)}
            onSuccess={() => batchOps.clearBatch("bid")}
            onRemoveItem={(item) => batchOps.removeFromBatch(item, "bid")}
          />
        )}

        {showColBidCard && <ColBidCard collectionAddress={colAddress} chainId={chainId} floorPrice={floorPrice} onClose={() => setShowColBidCard(false)} />}
      </AnimatePresence>
    </div>
  )
}
