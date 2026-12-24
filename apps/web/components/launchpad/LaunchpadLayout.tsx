import type { ReactNode } from "react"
import Image from "next/image"
import { RegisterCollection } from "@/components/RegisterCollection"
import { LoadingMark } from "@/components/ui/Skeleton"
import { LaunchCollection } from "./LaunchCollection"
import { CollectionCardSkeletons } from "./CollectionCard"

/** The page around the grid, shared with loading.tsx. */
export function LaunchpadLayout({ loading, children }: { loading?: boolean; children: ReactNode }) {
  return (
    <div className="frame workspace">
      {/* While loading, a dialog opened from here would vanish with the skeleton. */}
      <header className="wall-banner launch-banner" inert={loading}>
        <div className="wall-art"><Image src="/art/day/launchpad.webp" alt="" width={1536} height={1024} preload sizes="(max-width: 720px) 100vw, 1035px" /></div>
        <div className="relative">
          <h1 className="mb-2">Launchpad</h1>
          <p className="max-w-sm">Mint an NFT or deploy your own collection.</p>
        </div>
        <div className="relative flex flex-wrap items-center gap-3 self-start">
          <LaunchCollection />
          <RegisterCollection />
        </div>
      </header>
      <h2 className="mint-heading">Collections</h2>
      {children}
    </div>
  )
}

export function MintGrid({ children }: { children: ReactNode }) {
  return <div className="mint-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">{children}</div>
}

export function CollectionsSkeleton() {
  return (
    <>
      <MintGrid><CollectionCardSkeletons /></MintGrid>
      <LoadingMark label="Loading collections" />
    </>
  )
}
