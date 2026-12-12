import CollectionsCol from "../../components/features/collections/CollectionsCol"
import { CollectionsSearch } from "@/components/features/collections/CollectionsSearch"
import { CollectionService } from "@/services/collections.service"
import { Collection } from "@/types/user.types"
import { Pagination } from "@/components/ui/ServerPagination"
import { getServerSupabase } from "@/lib/supabase/server"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { clampInt, sanitizePostgrestSearch } from "@/lib/validation"

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  const supabase = await getServerSupabase()
  const { page: pageStr, q } = await searchParams
  const page = clampInt(pageStr, 1, 1, 100_000)
  const search = (typeof q === "string" ? q : "").trim().slice(0, 64)

  const { collections, totalPages } = await CollectionService.getCollectionsWithTopBids(supabase, {
    chainId: DATA_CHAIN_ID,
    page,
    limit: 20,
    search: sanitizePostgrestSearch(search) || undefined,
  })

  return (
    <section className="frame workspace">
      <header className="directory-head">
        <h1>Collections</h1>
        <CollectionsSearch key={search} initialQuery={search} />
      </header>
      <CollectionsCol collections={collections as Collection[]} offset={(page - 1) * 20} />

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-4">
          <Pagination currentPage={page} totalPages={totalPages} baseUrl="/collections" query={{ q: search || undefined }} />
        </div>
      )}
    </section>
  )
}
