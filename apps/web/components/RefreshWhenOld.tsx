"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

const OLD_MS = 60_000
/** The server may still be rendering the new version at the first try. */
const TRY_EVERY_MS = 2_500
const TRIES = 3

/**
 * For prerendered pages with live data. The first visitor after a quiet while
 * gets the stored version at once, however old it is, and only then does the
 * server render a new one: this brings it in without a reload.
 */
export function RefreshWhenOld({ renderedAt }: { renderedAt: number }) {
  const router = useRouter()
  useEffect(() => {
    if (Date.now() - renderedAt < OLD_MS) return
    let tries = 0
    const timer = setInterval(() => {
      if (++tries === TRIES) clearInterval(timer)
      router.refresh()
    }, TRY_EVERY_MS)
    // Runs again, and stops here, when the new version arrives with its own time.
    return () => clearInterval(timer)
  }, [renderedAt, router])
  return null
}
