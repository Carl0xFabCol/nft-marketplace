import "../../../bays.css"
import "../../../swap.css"
import "../../../pools.css"
import { PoolHeader } from "@/components/pools/PoolHeader"
import { LoadingMark } from "@/components/ui/Skeleton"

export default function Loading() {
  return (
    <section className="frame discover">
      <PoolHeader pool={null} />
      <div className="pool-grid" aria-hidden><div className="bone-box h-[640px] rounded-lg" /><div className="bone-box h-[440px] rounded-lg" /></div>
      <LoadingMark label="Loading pool" />
    </section>
  )
}
