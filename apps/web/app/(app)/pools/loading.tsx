import "../../bays.css"
import "../../pools.css"
import { PoolsHead, PoolsOverview, PoolTableSkeleton } from "@/components/pools/PoolTable"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <section className="frame discover">
      <PoolsOverview pools={null} />
      <PoolsHead />
      <PoolTableSkeleton />
      <PageLoadingMark label="Loading pools" />
    </section>
  )
}
