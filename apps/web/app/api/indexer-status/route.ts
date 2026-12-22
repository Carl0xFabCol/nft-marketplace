import { NextResponse } from "next/server"
import { createPublicClient, fallback, http } from "viem"
import { BACKUP_RPC_URLS, SUPPORTED_CHAINS } from "@/lib/chains"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { env } from "@/lib/env"
import { createSupabaseAdmin } from "@/lib/supabase/admin"
import type { IndexerStatusPayload } from "@/lib/indexerStatus"

// Footer indexer status: the indexer cursor vs the chain head.
//
// indexer_state is not readable by anon/authenticated (SEC-01), so this route
// reads it with the service role and returns only two block numbers. Both
// sides are read here, at the same moment, so the comparison is consistent.
// The snapshot is memoised per server instance to keep RPC/DB load flat no
// matter how many tabs poll, and the CDN answers most of them without running
// this at all. A failed read is never kept.

export const dynamic = "force-dynamic"

const TTL_MS = 10_000

// One short try per node. With retries, viem waits as long as a busy node asks for:
// minutes at times, and then an old cursor was compared with a new head.
const READ_MS = 5_000

const chain = SUPPORTED_CHAINS.find((c) => c.id === DATA_CHAIN_ID)
const client = chain
  ? createPublicClient({
      chain,
      transport: fallback([env.RPC_URL, BACKUP_RPC_URLS[chain.id]].map((url) => http(url, { timeout: READ_MS })), { retryCount: 0 }),
    })
  : null

let cached: { at: number; payload: IndexerStatusPayload } | null = null
let inflight: Promise<IndexerStatusPayload> | null = null

async function readIndexedBlock(): Promise<string | null> {
  const { data, error } = await createSupabaseAdmin().from("indexer_state").select("last_block").eq("chain_id", DATA_CHAIN_ID).abortSignal(AbortSignal.timeout(READ_MS)).maybeSingle()
  if (error) throw error
  return data?.last_block === null || data?.last_block === undefined ? null : String(data.last_block)
}

async function readHeadBlock(): Promise<string | null> {
  if (!client) return null
  return String(await client.getBlockNumber({ cacheTime: 0 }))
}

async function snapshot(): Promise<IndexerStatusPayload> {
  const [indexed, head] = await Promise.allSettled([readIndexedBlock(), readHeadBlock()])
  if (indexed.status === "rejected") console.error("indexer-status: cursor read failed:", indexed.reason)
  if (head.status === "rejected") console.error("indexer-status: head read failed:", head.reason)
  return {
    chainId: DATA_CHAIN_ID,
    indexedBlock: indexed.status === "fulfilled" ? indexed.value : null,
    headBlock: head.status === "fulfilled" ? head.value : null,
    checkedAt: new Date().toISOString(),
  }
}

export async function GET() {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    inflight ??= snapshot().finally(() => {
      inflight = null
    })
    const payload = await inflight
    cached = { at: Date.now(), payload }
  }
  const { payload } = cached
  const complete = payload.indexedBlock !== null && payload.headBlock !== null
  return NextResponse.json(payload, { headers: { "Cache-Control": complete ? "public, max-age=0, s-maxage=10, stale-while-revalidate=20" : "no-store" } })
}
