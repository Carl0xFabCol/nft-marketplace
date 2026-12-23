"use client"

import { useNow } from "@/hooks/useNow"
import { formatDuration } from "@/lib/dates"

/** "5m", "2h 10m": how long ago it was. The page may be older than it seems, so only the browser says it. */
export function Ago({ time }: { time: number }) {
  const now = useNow(60_000)
  return <time className="ago" dateTime={new Date(time * 1000).toISOString()}>{now !== null && formatDuration(now - time * 1000)}</time>
}
