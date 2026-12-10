"use client"

import { useQuery } from "@tanstack/react-query"
import { indexerStatusView, type IndexerHealth, type IndexerStatusPayload } from "@/lib/indexerStatus"
import { chainLabel } from "@/lib/chainGuard"

const POLL_MS = 15_000

const HEALTH: Record<IndexerHealth, { label: string; color: string; hint: string }> = {
  synced: { label: "SYNCED", color: "#44ef44", hint: "The indexer is within its confirmation window of the chain head." },
  behind: { label: "CATCHING UP", color: "#fbc053", hint: "The indexer is behind the chain head; recent activity may take a few minutes to appear." },
  stalled: { label: "STALLED", color: "#ff5c5c", hint: "The indexer is far behind the chain head; listings and activity may be out of date." },
  unknown: { label: "UNKNOWN", color: "#9ca3af", hint: "The indexer or chain status could not be read." },
}

const fmt = (n: bigint) => n.toLocaleString("en-US")

async function fetchStatus(): Promise<IndexerStatusPayload> {
  const res = await fetch("/api/indexer-status", { cache: "no-store" })
  if (!res.ok) throw new Error(`indexer-status ${res.status}`)
  return res.json()
}

/** Footer badge: the indexer cursor compared with the on-chain head. */
export function IndexerStatus() {
  const { data, isPending } = useQuery({
    queryKey: ["indexer-status"],
    queryFn: fetchStatus,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: 1,
  })

  const view = indexerStatusView(data)
  const meta = HEALTH[view.health]
  const chain = data ? chainLabel(data.chainId) : null
  const title = [meta.hint, chain && `Chain: ${chain}.`, data && `Checked ${new Date(data.checkedAt).toLocaleTimeString()}.`].filter(Boolean).join(" ")

  return (
    <div className="flex items-center gap-2 px-4 py-2 tabular-nums" title={title} aria-live="polite">
      <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: isPending ? HEALTH.unknown.color : meta.color }} />
      <span>INDEXER:</span>
      <span style={{ color: isPending ? undefined : meta.color }}>{isPending ? "…" : meta.label}</span>
      {view.indexedBlock !== null && view.headBlock !== null && (
        <span className="opacity-60 hidden sm:inline">
          #{fmt(view.indexedBlock)} / #{fmt(view.headBlock)}
          {view.lag !== null && ` · ${fmt(view.lag)} ${view.lag === BigInt(1) ? "block" : "blocks"} behind`}
        </span>
      )}
    </div>
  )
}
