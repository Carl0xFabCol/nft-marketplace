import { NFTDetailSkeleton } from "@/components/features/nft/NftDetailSkeleton"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <div className="frame workspace token">
      <NFTDetailSkeleton />
      <PageLoadingMark label="Loading NFT" />
    </div>
  )
}
