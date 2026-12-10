// lib/indexerStatus.ts
// Pure classification behind the footer's indexer status (unit-tested).
//
// The indexer only processes blocks at or below head - CONFIRMATIONS
// (apps/indexer: default 12), and polls every few seconds, so a healthy
// indexer always trails the chain head by a few blocks.

/** Lag (blocks) still considered in sync: confirmations (12) + polling slack. */
export const SYNCED_MAX_LAG = 20
/** Beyond this lag (~30 min of Sepolia blocks) the indexer is treated as stalled. */
export const STALLED_MIN_LAG = 150

export type IndexerHealth = "synced" | "behind" | "stalled" | "unknown"

/** JSON body of GET /api/indexer-status. Block numbers are decimal strings. */
export interface IndexerStatusPayload {
  chainId: number
  indexedBlock: string | null
  headBlock: string | null
  checkedAt: string
}

export interface IndexerStatusView {
  health: IndexerHealth
  indexedBlock: bigint | null
  headBlock: bigint | null
  /** head - indexed, never negative; null when either side is unknown. */
  lag: bigint | null
}

function toBlock(value: string | null | undefined): bigint | null {
  if (value === null || value === undefined || !/^\d+$/.test(value)) return null
  return BigInt(value)
}

export function indexerStatusView(payload: Pick<IndexerStatusPayload, "indexedBlock" | "headBlock"> | null | undefined): IndexerStatusView {
  const indexedBlock = toBlock(payload?.indexedBlock)
  const headBlock = toBlock(payload?.headBlock)
  if (indexedBlock === null || headBlock === null) return { health: "unknown", indexedBlock, headBlock, lag: null }

  const diff = headBlock - indexedBlock
  const lag = diff > BigInt(0) ? diff : BigInt(0)
  const health: IndexerHealth = lag <= BigInt(SYNCED_MAX_LAG) ? "synced" : lag < BigInt(STALLED_MIN_LAG) ? "behind" : "stalled"
  return { health, indexedBlock, headBlock, lag }
}
