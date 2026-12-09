// lib/dates.ts
// Date helpers shared by the bid/list flows. Contract expiries are epoch
// SECONDS — converting here avoids the recurring ms-vs-s bug.
export function dateToEpochSeconds(date: Date | number | string | null | undefined): number {
  if (date == null) return 0
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return 0
  return Math.floor(d.getTime() / 1000)
}

/**
 * Compact countdown: "2d 4h", "23h 41m", "12m", "<1m". Negative or zero → "0m".
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m"
  const totalMinutes = Math.floor(ms / 60_000)
  if (totalMinutes < 1) return "<1m"
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  return `${minutes}m`
}
