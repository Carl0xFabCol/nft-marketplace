import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { CollectionService } from "@/services/collections.service"
import { orNullInBuild, publicSupabase } from "@/lib/supabase/public"
import { CollectionCard } from "@/components/launchpad/CollectionCard"
import { EmptyState } from "@/components/ui/EmptyState"
import { LaunchpadLayout, MintGrid } from "@/components/launchpad/LaunchpadLayout"
import { RefreshWhenOld } from "@/components/RefreshWhenOld"

// Prerendered, and rendered again in the background at most every 30 seconds.
// Supply and mint price are read from the chain in the browser.
export const revalidate = 30

export default async function MintPage() {
  const page = await orNullInBuild(
    CollectionService.getCollections(publicSupabase, { chainId: DATA_CHAIN_ID, page: 1, limit: 24, sortBy: "volume", sortDir: "desc" }),
  )
  // eslint-disable-next-line react-hooks/purity -- a server component runs once for each version of the page
  const renderedAt = Date.now()

  return (
    <LaunchpadLayout>
      <RefreshWhenOld renderedAt={renderedAt} />
      {page?.collections.length ? (
        <MintGrid>
          {page.collections.map((col) => (
            <CollectionCard key={col.contract_address} collection={col} />
          ))}
        </MintGrid>
      ) : (
        <EmptyState art="collections">{page ? "No collections available to mint yet" : "Collections are unavailable right now"}</EmptyState>
      )}
    </LaunchpadLayout>
  )
}
