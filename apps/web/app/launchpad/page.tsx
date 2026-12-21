import { Suspense } from "react"
import Image from "next/image"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { RegisterCollection } from "@/components/RegisterCollection"
import { LaunchCollection } from "@/components/launchpad/LaunchCollection"
import { CollectionCard } from "@/components/launchpad/CollectionCard"
import { CollectionsSkeleton } from "@/components/launchpad/CollectionsSkeleton"

export default function MintPage() {
  return (
    <div className="frame workspace">
      {/* Header */}
      <header className="launch-banner">
        <div className="launch-art"><Image src="/patrons.webp" alt="" fill preload unoptimized /></div>
        <div className="relative">
          <h1 className="mb-2">Launchpad</h1>
          <p className="max-w-sm">Mint an NFT or deploy your own collection.</p>
        </div>
        <div className="relative flex flex-wrap items-center gap-3 self-start">
          <LaunchCollection />
          <RegisterCollection />
        </div>
      </header>

      {/* Grid with Suspense */}
      <h2 className="mint-heading">Collections</h2>
      <Suspense fallback={<CollectionsSkeleton />}>
        <CollectionsGrid />
      </Suspense>
    </div>
  )
}

async function CollectionsGrid() {
  const supabase = await getServerSupabase()
  const { collections } = await CollectionService.getCollections(supabase, {
    chainId: DATA_CHAIN_ID,
    page: 1,
    limit: 24,
    sortBy: "volume",
    sortDir: "desc",
  })

  if (!collections.length) return <p className="empty">No collections available to mint yet.</p>

  return (
    <div className="mint-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {collections.map((col) => (
        <CollectionCard key={col.contract_address} collection={col} />
      ))}
    </div>
  )
}
