import { CollectionsSkeleton, LaunchpadLayout } from "@/components/launchpad/LaunchpadLayout"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <LaunchpadLayout loading>
      <CollectionsSkeleton />
      <PageLoadingMark label="Loading launchpad" />
    </LaunchpadLayout>
  )
}
