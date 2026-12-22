import { MarketOverviewFallback } from "@/components/features/collections/MarketOverview"
import { TopCols24Skeleton } from "@/components/features/collections/TopCols24"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <section className="frame discover">
      <MarketOverviewFallback />
      <TopCols24Skeleton />
      <PageLoadingMark label="Loading marketplace" />
    </section>
  )
}
