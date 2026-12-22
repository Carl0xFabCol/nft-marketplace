import Link from "next/link"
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
        {image_url ? (
          <Image
            src={image_url}
            alt={name ?? "Collection"}
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-(--muted) text-sm">No image found</div>
        )}
        {is_verified && (
          <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-black/70 backdrop-blur px-2 py-1 text-xs">
            <BadgeCheck className="w-3.5 h-3.5 text-(--accent)" />
            <span>Verified</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="py-4 flex flex-col gap-3 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <Link className="font-(family-name:--serif) text-xl truncate hover:text-(--accent)" href={"/collection/" + contract_address}>{name || "Untitled"}</Link>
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
