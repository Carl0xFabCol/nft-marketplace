import { CollectionViewSkeleton } from "@/components/features/collections/collection/CollectionViewSkeleton"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

// In a route group so that it does not cover the token pages, which have their own.
export default function Loading() {
  return (
    <div className="frame workspace collection-view">
      <CollectionViewSkeleton />
      <PageLoadingMark label="Loading collection" />
    </div>
  )
}
