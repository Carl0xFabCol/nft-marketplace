"use client"
import { EmptyState } from "@/components/ui/EmptyState"
import { NFTMetadata } from "@/types/user.types"

interface NFTPropertiesProps {
  nft: {
    metadata?: NFTMetadata | null
  }
}

export function NFTProperties({ nft }: NFTPropertiesProps) {
  const attributes = nft.metadata?.attributes || []

  if (attributes.length === 0) {
    return (
      <EmptyState art="properties">No properties available</EmptyState>
    )
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      {attributes.map((attr, index) => (
        <div key={index} className="card rounded-lg p-4 border border-(--text)/20 hover:border-(--accent) transition-all cursor-pointer">
          {/* Trait type */}
          <div className="text-xs opacity-75 uppercase mb-1">{attr.trait_type}</div>

          {/* Value */}
          <div className="font-bold text-lg mb-2 break-words">{attr.value}</div>
        </div>
      ))}
    </div>
  )
}
