import { TokenMark } from "@/components/ui/Emblem"
import { Bone } from "@/components/ui/Skeleton"

export function ExplorerSkeleton() {
  return (
    <section>
      <div className="ranking-head explorer-head"><h2>Explore</h2></div>
      <div className="courses-list">
        <div className="course labels">{["Token", "Price", "Liquidity", "24h volume", "Est. APR"].map((label) => <span key={label}>{label}</span>)}</div>
        {[0, 1, 2, 3, 4].map((index) => (
          <div className="course" key={index}>
            <span className="collection-id"><TokenMark token={{ symbol: " " }} /><span><Bone>USDC</Bone><small><Bone>12 pools</Bone></small></span></span>
            {[0, 1, 2, 3].map((column) => <span key={column}><Bone>000.0 ETH</Bone></span>)}
          </div>
        ))}
      </div>
    </section>
  )
}
