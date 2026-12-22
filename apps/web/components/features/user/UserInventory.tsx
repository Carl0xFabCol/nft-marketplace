"use client"

import dynamic from "next/dynamic"
import { EmptyState } from "@/components/ui/EmptyState"
import { Presence } from "@/components/ui/Presence"
import { useMemo, useState, useEffect, useCallback, useRef, useSyncExternalStore } from "react"
import { Address } from "viem"
import { cardBadge, NFTCard, NftCardSkeletons, useCardToggle } from "../nft/NftCard"
import type { ListableItem } from "./UserListCard"
import { useUserNfts } from "@/hooks/useUserNfts"
import { useRealtimeListings } from "@/hooks/useRealtimeListings"
import { Collection, EnrichedUserNFT, UserListing, UserNFT } from "@/types/user.types"
import { useAccount } from "wagmi"
import { IoIosArrowDown } from "react-icons/io"
import { SortBy, SortDir } from "@/lib/constants"
import { UserService } from "@/services/user.service"
import { supabase } from "@/lib/supabase/client"
import { UseBatchOperationsReturn } from "@/hooks/useBatchOperations"
import { listingKey, toUserListing, upsertListingIntoNfts, deactivateListingInNfts, upsertListingIntoListings, deactivateListingInListings } from "@/lib/listingMerge"

const UserListCard = dynamic(() => import("./UserListCard").then((m) => m.UserListCard), { ssr: false })

interface UserInventoryProps {
  userAddress: Address
  chainId: number
  initialNfts: EnrichedUserNFT[]
  listings: UserListing[]
  collections: Collection[]
  batchOps: UseBatchOperationsReturn
  hasMoreNfts: boolean
  /** Sidebar filter: only show this collection ("" = all). */
  collectionAddress?: Address | ""
}

const PAGE_SIZE = 24

export default function UserInventory({ userAddress, chainId, initialNfts, hasMoreNfts, collections, batchOps, listings: initialListings, collectionAddress = "" }: UserInventoryProps) {
  const collectionFilter = collectionAddress ? (collectionAddress.toLowerCase() as Address) : undefined
  const [showListCard, setShowListCard] = useState(false)
  const [sortBy, setSortBy] = useState<SortBy>("price")
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [searchQuery, setSearchQuery] = useState("")
  // initialNfts is page 1 of every collection, sorted by price asc. When a
  // collection is selected on mount, start from its items and fetch the rest.
  const [nfts, setNfts] = useState(() => (collectionFilter ? initialNfts.filter((n) => n.collection_address.toLowerCase() === collectionFilter) : initialNfts))
  const [listings, setListings] = useState(initialListings ?? [])
  const [isLoading, setIsLoading] = useState(false)
  const [hasMore, setHasMore] = useState(hasMoreNfts)
  // Stops the infinite scroll after an error, which would otherwise ask again at once, forever.
  const [loadFailed, setLoadFailed] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )

  const observerRef = useRef<HTMLDivElement | null>(null)
  // Server data matches the default query (all collections, price asc), so
  // the first fetch is needed only when the component mounts with a filter.
  const isFirstRender = useRef(!collectionFilter)
  // Each fetch takes a ticket; a response whose ticket is stale (the filter
  // or sort changed meanwhile) is dropped instead of overwriting newer data.
  const requestIdRef = useRef(0)

  const { address } = useAccount()
  const isOwner = isMounted && address?.toLowerCase() === userAddress.toLowerCase()

  const { listTokensBatch, delistBatch, approveBatch, clearBatch, removeFromBatch } = batchOps

  // ─── Realtime backbone: merge every listings DB write into state ───
  // Indexer confirmations, price updates, delists and sales all land here;
  // the optimistic local patches below are reconciled by these same merges.
  const handleUpsertListing = useCallback((listing: UserListing) => {
    setNfts((prev) => upsertListingIntoNfts(prev, listing))
    setListings((prev) => upsertListingIntoListings(prev, listing))
  }, [])

  const handleDeactivateListing = useCallback((listing: UserListing) => {
    setNfts((prev) => deactivateListingInNfts(prev, listing))
    setListings((prev) => deactivateListingInListings(prev, listing))
  }, [])

  useRealtimeListings({
    userAddress,
    chainId,
    onUpsert: handleUpsertListing,
    onDeactivate: handleDeactivateListing,
  })

  // ─── Optimistic list patch: render as listed before the realtime round-trip ───
  const applyOptimisticList = useCallback(
    (items: ListableItem[]) => {
      if (!items.length) return
      items.forEach((item) => {
        const listing = toUserListing({
          collection_address: item.collection_address,
          token_id: String(item.token_id),
          chain_id: item.chain_id,
          seller_wallet: userAddress,
          price: item.price ? item.price.toString() : "0",
          is_active: true,
          status: "pending",
          source: "optimistic",
        })
        setNfts((prev) => upsertListingIntoNfts(prev, listing))
        setListings((prev) => upsertListingIntoListings(prev, listing))
      })
    },
    [userAddress],
  )

  const revertOptimisticList = useCallback((items: ListableItem[]) => {
    if (!items.length) return
    const keys = new Set(items.map((i) => listingKey(i.chain_id, i.collection_address, String(i.token_id))))
    setNfts((prev) => prev.map((nft) => (keys.has(listingKey(nft.chain_id, nft.collection_address, nft.token_id)) ? { ...nft, active_listing: null } : nft)))
  }, [])

  // ─── Optimistic delist patch ───
  const applyOptimisticDelist = useCallback((items: UserNFT[]) => {
    if (!items.length) return
    const keys = new Set(items.map((i) => listingKey(i.chain_id, i.collection_address, String(i.token_id))))
    setNfts((prev) => prev.map((nft) => (keys.has(listingKey(nft.chain_id, nft.collection_address, nft.token_id)) ? { ...nft, active_listing: null } : nft)))
  }, [])

  // If the delist tx fails, restore the listing from the live listings array.
  const revertOptimisticDelist = useCallback(
    (items: UserNFT[]) => {
      if (!items.length) return
      items.forEach((item) => {
        const key = listingKey(item.chain_id, item.collection_address, String(item.token_id))
        const listing = listings.find((l) => listingKey(l.chain_id, l.collection_address, l.token_id) === key)
        setNfts((prev) => prev.map((nft) => (listingKey(nft.chain_id, nft.collection_address, nft.token_id) === key ? { ...nft, active_listing: listing ?? nft.active_listing } : nft)))
      })
    },
    [listings],
  )

  // ─── Bid accepted: the token leaves the seller's wallet, drop it from state ───
  const handleBidAccepted = useCallback((sold: UserNFT) => {
    const key = listingKey(sold.chain_id, sold.collection_address, String(sold.token_id))
    setNfts((prev) => prev.filter((nft) => listingKey(nft.chain_id, nft.collection_address, nft.token_id) !== key))
    setListings((prev) => prev.filter((listing) => listingKey(listing.chain_id, listing.collection_address, listing.token_id) !== key))
    removeFromBatch(sold, "list")
    removeFromBatch(sold, "delist")
  }, [removeFromBatch])

  const { approvalMap, allApproved, handleDelist, approveCollection } = useUserNfts({
    nfts,
    batchOps,
    userAddress,
    chainId,
    onDelist: applyOptimisticDelist,
    onDelistFail: revertOptimisticDelist,
  })

  const toggleCard = useCardToggle(batchOps, { approvals: approvalMap })

  const reload = useCallback(async () => {
    if (!userAddress) return
    const requestId = ++requestIdRef.current
    setIsLoading(true)

    try {
      const data = await UserService.getUserNFTsPaginated(supabase, userAddress, {
        chainId,
        page: 1,
        limit: PAGE_SIZE,
        collectionAddress: collectionFilter,
        sortBy,
        sortDir,
      })
      if (requestId !== requestIdRef.current) return
      setNfts(data.nfts)
      setCurrentPage(1)
      setLoadFailed(false)
      setHasMore(data.hasMore)
    } catch (error) {
      if (requestId === requestIdRef.current) console.error("Error reloading NFTs:", error)
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false)
    }
  }, [userAddress, chainId, collectionFilter, sortBy, sortDir])

  // Refetch page 1 whenever the sort or the collection filter changes. Until
  // it lands, show the already-loaded items of the selected collection.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    reload()
  }, [reload])

  const loadMore = useCallback(async () => {
    if (!userAddress || isLoading || !hasMore) return

    const requestId = ++requestIdRef.current
    setIsLoading(true)

    try {
      const nextPage = currentPage + 1
      const data = await UserService.getUserNFTsPaginated(supabase, userAddress, {
        chainId,
        page: nextPage,
        limit: PAGE_SIZE,
        collectionAddress: collectionFilter,
        sortBy,
        sortDir,
      })
      if (requestId !== requestIdRef.current) return

      setNfts((prev) => {
        const existingIds = new Set(prev.map((n) => listingKey(n.chain_id, n.collection_address, n.token_id)))
        return [...prev, ...data.nfts.filter((n) => !existingIds.has(listingKey(n.chain_id, n.collection_address, n.token_id)))]
      })

      setCurrentPage(nextPage)
      setHasMore(data.hasMore)
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      console.error("Error loading more NFTs:", error)
      setLoadFailed(true)
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false)
    }
  }, [userAddress, chainId, collectionFilter, currentPage, isLoading, hasMore, sortBy, sortDir])

  useEffect(() => {
    const el = observerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isLoading && hasMore && !loadFailed) loadMore()
      },
      { rootMargin: "200px", threshold: 0.1 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, isLoading, hasMore, loadFailed])

  // Invalidate any in-flight fetch on unmount so it can't set state.
  useEffect(
    () => () => {
      requestIdRef.current++
    },
    [],
  )

  const filteredNFTs = useMemo(() => {
    const inCollection = collectionFilter ? nfts.filter((nft) => nft.collection_address.toLowerCase() === collectionFilter) : nfts
    if (!searchQuery) return inCollection
    const q = searchQuery.toLowerCase()
    return inCollection.filter((nft) => nft.token_id.toString().includes(q))
  }, [nfts, searchQuery, collectionFilter])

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
    <div className="grow flex flex-col min-h-0">
      <div className="flex gap-4 items-center flex-wrap mb-4">
        {isOwner && (
          <div className="py-2 flex gap-2 flex-wrap">
            <button
              onClick={() => listTokensBatch.length > 0 && setShowListCard(true)}
              disabled={listTokensBatch.length === 0}
              className={`rounded flex gap-3 py-1 px-6 border border-(--accent) transition-all ${
                listTokensBatch.length > 0 ? "bg-(--accent) text-(--bg-secondary) hover:opacity-90" : "opacity-30 cursor-default"
              }`}
            >
              <span>List</span>
              <span>{listTokensBatch.length}</span>
            </button>

            <button
              onClick={handleDelist}
              disabled={delistBatch.length === 0}
              className={`rounded flex gap-3 py-1 px-6 border border-(--accent) transition-all ${
                delistBatch.length > 0 ? "bg-(--accent) text-(--bg-secondary) hover:opacity-90" : "opacity-30 cursor-default"
              }`}
            >
              <span>Delist</span>
              <span>{delistBatch.length}</span>
            </button>

            {!allApproved && approveBatch.length > 0 && (
              <button onClick={() => approveCollection(approveBatch[0])} className="rounded flex gap-3 py-1 px-6 bg-(--accent) text-(--bg-secondary) hover:opacity-90">
                <span>Approve</span>
                <span>{approveBatch.length}</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-4 ml-auto">
          {(["price", "id"] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                if (sortBy === s) setSortDir((d) => (d === "asc" ? "desc" : "asc"))
                else {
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

          <input
            type="text"
            placeholder="Search token ID"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="px-3 py-1 rounded border border-(--text)/20 bg-transparent text-sm"
          />
        </div>
      </div>

      {sortedNFTs.length === 0 && !isLoading && (
        <EmptyState art={searchQuery ? "search" : "inventory"}>{searchQuery ? "No token ID matches your search" : "No NFTs here yet"}</EmptyState>
      )}

      <div className="grow min-h-0 overflow-y-auto">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4 pr-2">
          {sortedNFTs.map((nft) => (
            <NFTCard
              key={`${nft.chain_id}-${nft.collection_address}-${nft.token_id}`}
              isUserPage
              token={nft}
              badge={cardBadge(nft, batchOps)}
              onToggle={toggleCard}
              isOwner={isOwner}
              onBidAccepted={handleBidAccepted}
            />
          ))}
          {isLoading && (hasMore || !sortedNFTs.length) && <NftCardSkeletons count={12} />}
          {hasMore && (
            <div ref={observerRef} role="status" className="h-10 col-span-full text-center">
              <span className="sr-only">{isLoading && "Loading more"}</span>
              {loadFailed && !isLoading && <button onClick={() => { setLoadFailed(false); loadMore() }} className="px-4 py-1 rounded">Could not load more. Try again</button>}
            </div>
          )}
        </div>
      </div>

      <Presence>
        {showListCard && (
          <UserListCard
            removeFromBatch={removeFromBatch}
            items={listTokensBatch}
            chainId={chainId}
            collections={collections}
            listings={listings}
            onOptimisticList={applyOptimisticList}
            onOptimisticListFail={revertOptimisticList}
            onClose={() => setShowListCard(false)}
            onSuccess={() => {
              clearBatch("list")
              setShowListCard(false)
            }}
          />
        )}
      </Presence>
    </div>
  )
}
