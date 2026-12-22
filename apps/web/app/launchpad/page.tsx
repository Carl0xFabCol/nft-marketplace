import { Suspense } from "react"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { CollectionService } from "@/services/collections.service"
import { getServerSupabase } from "@/lib/supabase/server"
import { CollectionCard } from "@/components/launchpad/CollectionCard"
import { EmptyState } from "@/components/ui/EmptyState"
import { CollectionsSkeleton, LaunchpadLayout, MintGrid } from "@/components/launchpad/LaunchpadLayout"

export default function MintPage() {
  return (
    <LaunchpadLayout>
      <Suspense fallback={<CollectionsSkeleton />}>
        <CollectionsGrid />
      </Suspense>
    </LaunchpadLayout>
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

  if (!collections.length) return <EmptyState art="collections">No collections available to mint yet</EmptyState>

  return (
    <MintGrid>
      {collections.map((col) => (
        <CollectionCard key={col.contract_address} collection={col} />
      ))}
    </MintGrid>
  )
}
