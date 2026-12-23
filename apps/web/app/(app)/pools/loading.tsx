import "../../bays.css"
import "../../swap.css"
import "../../pools.css"
import { ExplorerSkeleton } from "@/components/pools/ExplorerSkeleton"
import { PoolsOverview } from "@/components/pools/PoolsOverview"
import { LoadingMark } from "@/components/ui/Skeleton"

export default function Loading() {
  return (
    <section className="frame discover">
      <PoolsOverview market={null} />
      <ExplorerSkeleton />
      <LoadingMark label="Loading pools" />
    </section>
  )
}
