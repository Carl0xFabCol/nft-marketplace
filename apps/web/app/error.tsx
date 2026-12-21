"use client"

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="frame py-24 text-center" role="alert">
      <h1 className="text-4xl mb-3">Unable to load this page</h1>
      <p className="text-(--muted) mb-6">Check your connection and try again.</p>
      <button className="action mx-auto" onClick={reset}>Try again</button>
    </section>
  )
}
