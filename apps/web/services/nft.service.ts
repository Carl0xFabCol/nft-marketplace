// services/nft.service.ts
import { supabase } from "@/lib/supabase/client"
import { COLLECTION_COLUMNS, LISTING_COLUMNS, TOKEN_BID_COLUMNS, type CollectionBidRowText, type CollectionRowText, type TokenBidRowText } from "@/lib/supabase/columns"
import { Address, isAddress } from "viem"
import { SUPPORTED_CHAIN_IDS, tryNormalizeTokenId, ZERO_ADDRESS } from "@marketplace/shared"
import { Collection, EnrichedUserNFT, NFTDetail } from "@/types/user.types"
import { clampInt, sanitizePostgrestSearch } from "@/lib/validation"

const ZERO = ZERO_ADDRESS

type TopBid = NonNullable<EnrichedUserNFT["topBid"]>
type TokenBidRow = Pick<TokenBidRowText, "token_id" | "price" | "bidder_wallet" | "collection_address">
type CollectionBidRow = Pick<CollectionBidRowText, "collection_address" | "price" | "bidder_wallet" | "quantity">
type CollectionRow = CollectionRowText

/** What a card shows. The full metadata is only read on the token's own page. */
const CARD_COLUMNS = "id, token_id, collection_address, owner_wallet, chain_id, name, image_url, metadata_name:metadata->>name"
type CardRow = Omit<EnrichedUserNFT, "metadata"> & { metadata_name: string | null }

interface ListOptions {
  chainId: number
  page?: number
  limit?: number
  onlyListed?: boolean
  sortBy?: "price" | "id"
  sortDir?: "asc" | "desc"
}

export interface NFTPage {
  nfts: EnrichedUserNFT[]
  page: number
  limit: number
  total: number
  totalPages: number
  hasMore: boolean
}

const bidKey = (token: { collection_address?: string | null; token_id: string | null }) => `${String(token.collection_address).toLowerCase()}:${token.token_id}`

function requireSupportedChain(chainId: number) {
  if (!SUPPORTED_CHAIN_IDS.includes(chainId as (typeof SUPPORTED_CHAIN_IDS)[number])) throw new Error("Invalid chain id")
}

function nftQuery(collectionAddress: Address, tokenId: string, chainId: number) {
  return supabase.from("nfts").select("*").eq("collection_address", collectionAddress.toLowerCase()).eq("token_id", tokenId).eq("chain_id", chainId).single()
}

function pickHighestBid(tokenBid?: TopBid | null, collectionBid?: TopBid | null): TopBid | null {
  if (tokenBid && collectionBid) return BigInt(tokenBid.price) >= BigInt(collectionBid.price) ? tokenBid : collectionBid
  return tokenBid ?? collectionBid ?? null
}

function toTopBid(row: TokenBidRow | CollectionBidRow, kind: "token" | "collection"): TopBid {
  return {
    kind,
    collection_address: (row.collection_address ?? "") as Address,
    price: row.price ?? "0",
    bidder_wallet: (row.bidder_wallet ?? "") as Address,
    quantity: "quantity" in row ? (row.quantity ?? undefined) : undefined,
    token_id: "token_id" in row ? (row.token_id ?? undefined) : undefined,
  }
}

export class NFTService {
  /**
   * Full detail of an NFT (row + listing + bids + collection + history).
   * All queries run in parallel — no extra roundtrips.
   */
  static async getNFTDetail(collectionAddress: Address, tokenId: string, chainId: number): Promise<NFTDetail | null> {
    const canonicalTokenId = tryNormalizeTokenId(tokenId)
    if (!isAddress(collectionAddress) || !canonicalTokenId || !SUPPORTED_CHAIN_IDS.includes(chainId as (typeof SUPPORTED_CHAIN_IDS)[number])) return null

    try {
      const [nftRes, listingRes, bidsRes, collectionRes, historyRes] = await Promise.allSettled([
        nftQuery(collectionAddress, canonicalTokenId, chainId),

        supabase.from("listings").select(LISTING_COLUMNS).eq("collection_address", collectionAddress.toLowerCase()).eq("token_id", canonicalTokenId).eq("chain_id", chainId).eq("is_active", true).maybeSingle(),

        supabase.from("token_bids").select(TOKEN_BID_COLUMNS).eq("collection_address", collectionAddress.toLowerCase()).eq("token_id", canonicalTokenId).eq("chain_id", chainId).eq("is_active", true).order("price", { ascending: false }),

        supabase.from("collections").select(COLLECTION_COLUMNS).eq("contract_address", collectionAddress.toLowerCase()).eq("chain_id", chainId).single(),

        supabase.from("activity").select("*").eq("collection_address", collectionAddress.toLowerCase()).eq("token_id", canonicalTokenId).eq("chain_id", chainId).order("created_at", { ascending: false }).limit(50),
      ])

      if (nftRes.status === "rejected" || !nftRes.value.data) return null

      // Addresses/metadata come back as loose `string`/`Json` from the DB types;
      // the domain types narrow them to `Address` / `NFTMetadata`.
      return {
        ...nftRes.value.data,
        listing: listingRes.status === "fulfilled" ? listingRes.value.data : undefined,
        bids: bidsRes.status === "fulfilled" ? (bidsRes.value.data ?? []) : [],
        collection: collectionRes.status === "fulfilled" ? collectionRes.value.data : undefined,
        history: historyRes.status === "fulfilled" ? (historyRes.value.data ?? []) : [],
      } as NFTDetail
    } catch (error) {
      console.error("Error fetching NFT detail:", error)
      return null
    }
  }

  /** What the page title and preview need. Same request as in getNFTDetail, so a render that does both sends it once. */
  static async getNFT(collectionAddress: Address, tokenId: string, chainId: number): Promise<{ name: string | null; image_url: string | null; token_uri: string | null } | null> {
    const canonicalTokenId = tryNormalizeTokenId(tokenId)
    if (!isAddress(collectionAddress) || !canonicalTokenId) return null
    const { data } = await nftQuery(collectionAddress, canonicalTokenId, chainId)
    return data
  }

  /**
   * Collection NFTs with pagination.
   */
  static async getCollectionNFTs(collectionAddress: Address, options: ListOptions): Promise<NFTPage> {
    requireSupportedChain(options.chainId)
    const collection = collectionAddress.toLowerCase()
    const [page, collectionBids] = await Promise.all([this.listNFTs({ collection }, options), this.fetchTopCollectionBidsMap([collection], options.chainId)])
    return this.withTopBids(page, options.chainId, collectionBids)
  }

  /**
   * An owner's NFTs with pagination.
   */
  static async getNFTsByOwner(ownerAddress: Address, options: ListOptions & { collectionAddress?: Address }): Promise<NFTPage> {
    // Guard: return empty result if ownerAddress is not a valid string
    if (typeof ownerAddress !== "string" || !ownerAddress) {
      return { nfts: [], page: 1, limit: 24, total: 0, totalPages: 0, hasMore: false }
    }

    const { chainId } = options
    const page = await this.listNFTs({ owner: ownerAddress.toLowerCase(), collection: options.collectionAddress?.toLowerCase() }, options)
    const collections = [...new Set(page.nfts.map((nft) => nft.collection_address.toLowerCase()))]
    const [collectionBids, collectionsMap] = await Promise.all([this.fetchTopCollectionBidsMap(collections, chainId), this.fetchCollectionsMap(collections, chainId)])
    const enriched = await this.withTopBids(page, chainId, collectionBids)
    return { ...enriched, nfts: enriched.nfts.map((nft) => ({ ...nft, collection: collectionsMap.get(nft.collection_address.toLowerCase()) ?? null })) }
  }

  /**
   * Search NFTs by token id or metadata name.
   */
  static async searchNFTs(query: string, chainId: number, limit = 10) {
    const term = sanitizePostgrestSearch(query)
    if (!term) return []

    const safeLimit = clampInt(limit, 10, 1, 50)
    const { data, error } = await supabase
      .from("nfts")
      .select(`*, collections!inner(name)`)
      .eq("chain_id", chainId)
      .or(`token_id.eq.${term},metadata->name.ilike.%${term}%`)
      .limit(safeLimit)

    if (error) throw error
    return data || []
  }

  // ─── private helpers ──────────────────────────────────────────────────────

  /**
   * One page of NFTs with their active listing, read with the total in a single
   * query. The database sorts, so the price order holds across pages; tokens
   * without a listing go last.
   */
  private static async listNFTs(
    { collection, owner }: { collection?: string; owner?: string },
    { chainId, onlyListed = false, sortBy = "id", sortDir = "asc", ...options }: ListOptions,
  ): Promise<NFTPage> {
    requireSupportedChain(chainId)
    const page = clampInt(options.page, 1, 1, 100_000)
    const limit = clampInt(options.limit, 24, 1, 100)
    const from = (page - 1) * limit
    const ascending = sortDir === "asc"

    // The foreign key carries the chain, so the listing is always of this token on this chain.
    let query = supabase
      .from("nfts")
      .select(`${CARD_COLUMNS}, active_listing:listings!listings_nft_fk${onlyListed ? "!inner" : ""}(${LISTING_COLUMNS})`, { count: "exact" })
      .eq("chain_id", chainId)
      .eq("active_listing.is_active", true)
    if (collection) query = query.eq("collection_address", collection)
    if (owner) query = query.eq("owner_wallet", owner).eq("active_listing.seller_wallet", owner)
    else query = query.neq("owner_wallet", ZERO)
    if (sortBy === "price") query = query.order("active_listing(price)", { ascending, nullsFirst: false })
    query = query.order("token_id", { ascending: sortBy === "price" || ascending })

    const { data, count, error } = await query.range(from, from + limit - 1)
    // PGRST103: the page starts after the last row.
    if (error && error.code !== "PGRST103") throw error

    const nfts = ((data ?? []) as unknown as CardRow[]).map(({ metadata_name, ...nft }) => ({ ...nft, metadata: metadata_name ? { name: metadata_name } : null }) as EnrichedUserNFT)
    const total = count ?? 0
    const totalPages = Math.ceil(total / limit)
    return { nfts, page, limit, total, totalPages, hasMore: page < totalPages }
  }

  private static async withTopBids(page: NFTPage, chainId: number, collectionBids: Map<string, TopBid>): Promise<NFTPage> {
    const tokenBids = await this.fetchTopBidsMap(page.nfts, chainId)
    return {
      ...page,
      nfts: page.nfts.map((nft) => ({ ...nft, topBid: pickHighestBid(tokenBids.get(bidKey(nft)), collectionBids.get(nft.collection_address.toLowerCase())) })),
    }
  }

  /**
   * Map bidKey(token) → highest active bid.
   */
  private static async fetchTopBidsMap(nfts: EnrichedUserNFT[], chainId: number): Promise<Map<string, TopBid>> {
    if (nfts.length === 0) return new Map()

    const { data } = await supabase
      .from("token_bids")
      .select("token_id, price::text, bidder_wallet, collection_address")
      .eq("is_active", true)
      .eq("chain_id", chainId)
      .in("collection_address", [...new Set(nfts.map((nft) => nft.collection_address.toLowerCase()))])
      .in("token_id", [...new Set(nfts.map((nft) => nft.token_id))])

    // Keep only the highest bid per token
    const map = new Map<string, TopBid>()
    for (const bid of (data ?? []) as TokenBidRow[]) {
      const key = bidKey(bid)
      const existing = map.get(key)
      if (!existing || BigInt(bid.price ?? 0) > BigInt(existing.price)) {
        map.set(key, toTopBid(bid, "token"))
      }
    }
    return map
  }

  /**
   * Map collection_address → highest active collection bid.
   */
  private static async fetchTopCollectionBidsMap(collections: string[], chainId: number): Promise<Map<string, TopBid>> {
    if (collections.length === 0) return new Map()

    // One best bid per collection, however many there are.
    const { data } = await supabase
      .from("collections")
      .select("contract_address, collection_bids(collection_address, price::text, bidder_wallet, quantity)")
      .eq("chain_id", chainId)
      .in("contract_address", collections)
      .eq("collection_bids.is_active", true)
      .order("price", { referencedTable: "collection_bids", ascending: false })
      .limit(1, { referencedTable: "collection_bids" })

    const map = new Map<string, TopBid>()
    for (const row of (data ?? []) as Array<{ contract_address: string; collection_bids: CollectionBidRow[] }>) {
      if (row.collection_bids?.[0]) map.set(row.contract_address.toLowerCase(), toTopBid(row.collection_bids[0], "collection"))
    }
    return map
  }

  /**
   * Map contract_address → collection.
   * Avoids the double roundtrip: queries collections directly by address.
   */
  private static async fetchCollectionsMap(collections: string[], chainId: number): Promise<Map<string, Collection>> {
    if (collections.length === 0) return new Map()

    const { data } = await supabase
      .from("collections")
      .select(COLLECTION_COLUMNS)
      .eq("chain_id", chainId)
      .in("contract_address", collections)

    const map = new Map<string, Collection>()
    for (const row of (data ?? []) as CollectionRow[]) {
      map.set(row.contract_address.toLowerCase(), {
        ...row,
        contract_address: row.contract_address as Address,
        nft_count: 0,
      })
    }
    return map
  }
}
