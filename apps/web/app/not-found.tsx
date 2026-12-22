import Image from "next/image"
import Link from "next/link"

export const metadata = { title: "Page not found" }

export default function NotFound() {
  return (
    <section className="frame notice">
      <Image src="/art/not-found.webp" alt="" width={1200} height={800} unoptimized />
      <h1 className="text-4xl mb-3">Page not found</h1>
      <p className="text-(--muted) mb-6">Check the address, or browse the marketplace.</p>
      <Link className="action mx-auto" href="/explore">Explore NFTs</Link>
    </section>
  )
}
