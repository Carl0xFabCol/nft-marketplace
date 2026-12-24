import Image from "next/image"
import Link from "next/link"

export function NotFoundNotice() {
  return (
    <section className="frame notice">
      <Image src="/art/day/not-found.webp" alt="" width={1200} height={800} sizes="(max-width: 620px) 92vw, 560px" />
      <h1 className="text-4xl mb-3">Page not found</h1>
      <p className="text-(--muted) mb-6">Check the address, or browse the marketplace.</p>
      <Link className="action mx-auto" href="/explore">Explore NFTs</Link>
    </section>
  )
}
