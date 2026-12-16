import { NextResponse, type NextRequest } from "next/server"
import { createPublicClient, http, isHex, type Hex } from "viem"
import { parseOrderComponents, submitOrder, type ChainReader } from "@marketplace/seaport"
import { SEAPORT_CHAINS, CHAIN_IDS } from "@marketplace/shared"
import { env } from "@/lib/env"
import { clientIp, rateLimit } from "@/lib/rateLimit"
import { createOrderStore, orderErrorResponse } from "@/lib/seaportOrders"
import { createSupabaseAdmin } from "@/lib/supabase/admin"

// POST /api/orders: puts a signed Seaport order in the order book.
//
// Body: { chainId, order: OrderComponents (amounts as decimal strings), signature }.
// The signature proves who the offerer is, so no session is needed. The order
// is stored only after @marketplace/seaport's submitOrder has checked shape,
// fee in force, signature (EOA and smart wallets), counter, on-chain status,
// and the seller's ownership and approval or the bidder's balance and
// allowance. The database repeats the fee, expiry and known-owner checks.

export const dynamic = "force-dynamic"

const MAX_BODY_BYTES = 32 * 1024

const PRIVATE_RPC: Partial<Record<number, string | undefined>> = {
  [CHAIN_IDS.ELYSIUM_MAINNET]: env.ELYSIUM_MAINNET_RPC_URL,
}

const clients = new Map<number, ChainReader>()

function chainClient(chainId: number): ChainReader | null {
  const config = SEAPORT_CHAINS[chainId]
  if (!config) return null
  let client = clients.get(chainId)
  if (!client) {
    client = createPublicClient({ transport: http(PRIVATE_RPC[chainId] ?? config.publicRpcUrl, { timeout: 8_000 }) })
    clients.set(chainId, client)
  }
  return client
}

function reply(status: number, body: unknown) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!rateLimit(`orders:${clientIp(req)}`, 30, 60_000)) return reply(429, { error: "Too many orders", code: "rate_limited" })

  const length = Number(req.headers.get("content-length") ?? "0")
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return reply(413, { error: "Request too large", code: "format" })

  let body: { chainId?: unknown; order?: unknown; signature?: unknown }
  try {
    const raw = await req.text()
    if (raw.length > MAX_BODY_BYTES) return reply(413, { error: "Request too large", code: "format" })
    body = JSON.parse(raw)
  } catch {
    return reply(400, { error: "Invalid request body", code: "format" })
  }

  const chainId = body?.chainId
  if (typeof chainId !== "number" || !Number.isInteger(chainId)) return reply(400, { error: "invalid chainId", code: "format" })
  const signature = body.signature
  if (typeof signature !== "string" || !isHex(signature) || signature.length < 4 || signature.length > 4096) {
    return reply(400, { error: "invalid signature", code: "format" })
  }
  const client = chainClient(chainId)
  if (!client) return reply(422, { error: `chain ${chainId} is not supported`, code: "chain" })

  try {
    const components = parseOrderComponents(body.order)
    const store = createOrderStore(createSupabaseAdmin())
    const result = await submitOrder({ chainId, components, signature: signature as Hex }, { client, store })
    return reply(201, { id: result.id, orderHash: result.orderHash, kind: result.order.kind })
  } catch (e) {
    const { status, body: errorBody } = orderErrorResponse(e)
    if (status >= 500) console.error("orders: submit failed:", e)
    return reply(status, errorBody)
  }
}
