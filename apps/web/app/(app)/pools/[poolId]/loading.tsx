import "../../../bays.css"
import "../../../pools.css"
import { PoolHeader } from "@/components/pools/PoolHeader"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <section className="frame discover">
      <PoolHeader pool={null} />
      <PageLoadingMark label="Loading pool" />
    </section>
  )
}
