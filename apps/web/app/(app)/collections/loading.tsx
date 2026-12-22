import { CollectionDirectory } from "@/components/features/collections/CollectionsSearch"
import { PageLoadingMark } from "@/components/ui/PageLoadingMark"

export default function Loading() {
  return (
    <section className="frame workspace">
      <CollectionDirectory collections={null} search="" offset={0} />
      <PageLoadingMark label="Loading collections" />
    </section>
  )
}
