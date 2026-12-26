"use client"

import Image from "next/image"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="frame notice" role="alert">
      <Image src="/art/day/error.webp" alt="" width={1200} height={800} sizes="(max-width: 620px) 92vw, 560px" />
      <h1 className="text-4xl mb-3">Unable to load this page</h1>
      <p className="text-(--muted) mb-6">Check your connection and try again.</p>
      <button className="action mx-auto" onClick={reset}>Try again</button>
    </section>
  )
}
