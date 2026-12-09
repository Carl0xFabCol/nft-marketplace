"use client"

import { useEffect, useState } from "react"

/** Current epoch ms, re-rendered every `intervalMs`. Null until mounted (avoids SSR/client mismatch). */
export function useNow(intervalMs = 30_000): number | null {
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    // Set on the next tick, not synchronously in the effect body.
    const first = setTimeout(() => setNow(Date.now()), 0)
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [intervalMs])

  return now
}
