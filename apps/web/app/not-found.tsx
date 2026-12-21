import Link from "next/link"

export const metadata = { title: "Page not found" }

export default function NotFound() {
  return (
    <section className="frame py-24 text-center">
      <h1 className="text-4xl mb-3">Page not found</h1>
      <p className="text-(--muted) mb-6">Check the address, or browse the marketplace.</p>
      <Link className="action mx-auto" href="/explore">Explore NFTs</Link>
    </section>
  )
}
