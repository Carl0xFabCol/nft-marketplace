// app/(app)/collection/[colAddress]/(collection)/page.tsx
import { publicSupabase as supabase } from "@/lib/supabase/public"
import { COLLECTION_BID_COLUMNS } from "@/lib/supabase/columns"

import ColInfo from "@/components/features/collections/collection/ColInfo"
import CollectionClientArea from "@/components/features/collections/collection/CollectionClientArea"
import { notFound } from "next/navigation"
import { isAddress } from "viem"
import { NFTService } from "@/services/nft.service"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"

export default async function CollectionPage({ params }: { params: Promise<{ colAddress: string }> }) {
  const { colAddress } = await params

  if (!isAddress(colAddress)) notFound()

  const chainId = DATA_CHAIN_ID

  const [initialNftsData, collectionBidsResult, collectionResult] = await Promise.all([
    // The order CollectionClientArea starts with, so that its next pages follow on.
    NFTService.getCollectionNFTs(colAddress, { chainId, page: 1, limit: 24, sortBy: "price", sortDir: "asc" }),

    supabase
      .from("collection_bids")
      .select(COLLECTION_BID_COLUMNS)
      .eq("collection_address", colAddress.toLowerCase())
      .eq("chain_id", chainId)
      .eq("is_active", true)
      .gt("expires_at", new Date().toISOString())
      .order("price", { ascending: false }),

    supabase
      .from("collections")
      .select("name, image_url, royalty_fee, total_volume::text, total_sales, floor_price::text")
      .eq("contract_address", colAddress.toLowerCase())
      .eq("chain_id", chainId)
      .single(),
  ])

  return (
    <div className="frame workspace collection-view">
      <div>
        <ColInfo col={collectionResult.data} colAddress={colAddress} chainId={chainId} />
      </div>
      <CollectionClientArea
        colAddress={colAddress}
        chainId={chainId}
        name={collectionResult.data?.name ?? null}
        collectionBids={collectionBidsResult.data ?? []}
        initialNftsData={initialNftsData}
        initialFloorPrice={collectionResult.data?.floor_price ?? "0"}
      />
    </div>
  )
}
