import { HoverLink } from "@/components/ui/HoverLink"
import Image from "next/image"
import { Collection } from "@/types/user.types"
import { Bone, COLLECTION_PLACEHOLDERS } from "@/components/ui/Skeleton"
import { MintForm, MintFormSkeleton } from "@/components/MintForm"
import { BadgeCheck } from "lucide-react"

interface Props {
  collection: Collection
}

export function CollectionCard({ collection }: Props) {
  const { contract_address, name, symbol, image_url, is_verified } = collection

  return (
    <article className="group flex flex-col">
      {/* Image */}
      <div className="relative aspect-square w-full overflow-hidden border-b-6 border-(--stone) bg-(--accent)/10">
        <Image
          src={image_url || "/art/day/collection-placeholder.webp"}
          alt={name ?? "Collection"}
          fill
          // Collection images come from any host; only our placeholder can be resized.
          unoptimized={Boolean(image_url)}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {is_verified && (
          <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-(--bg)/85 backdrop-blur px-2 py-1 text-xs">
            <BadgeCheck className="w-3.5 h-3.5 text-(--accent)" />
            <span>Verified</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="py-4 flex flex-col gap-3 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <HoverLink className="font-(family-name:--serif) text-xl truncate hover:text-(--accent)" href={"/collection/" + contract_address}>{name || "Untitled"}</HoverLink>
          <span className="text-xs text-(--muted) shrink-0">{symbol}</span>
        </div>

        {/* Mint form */}
        <div className="mt-auto">
          <MintForm contractAddress={contract_address} name={name || ""} />
        </div>
      </div>
    </article>
  )
}

export function CollectionCardSkeletons() {
  return COLLECTION_PLACEHOLDERS.map((i) => (
    <article key={i} className="flex flex-col" inert>
      <div className="aspect-square w-full border-b-6 border-(--stone) bg-(--accent)/10" />
      <div className="py-4 flex flex-col gap-3 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-(family-name:--serif) text-xl truncate"><Bone>Collection</Bone></span>
          <span className="text-xs shrink-0"><Bone>SYMB</Bone></span>
        </div>
        <div className="mt-auto"><MintFormSkeleton /></div>
      </div>
    </article>
  ))
}
