import Image from "next/image"
import type { ReactNode } from "react"

type Relief = "collection-bids" | "token-bids" | "history" | "inventory" | "search" | "properties" | "collections"

/** A carved medallion over a short message, for lists with nothing in them. */
export function EmptyState({ art, children }: { art: Relief; children: ReactNode }) {
  return (
    <div className="empty-state">
      <Image src={`/art/empty-${art}.webp`} alt="" width={144} height={144} unoptimized />
      <p>{children}</p>
    </div>
  )
}
