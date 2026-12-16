// Server-only helpers for POST /api/orders: the Supabase-backed order store
// and the mapping from rejections to HTTP responses. Kept out of the route so
// they can be unit tested without Next.

import type { SupabaseClient } from "@supabase/supabase-js"
import { OrderValidationError, type OrderRow, type OrderStore } from "@marketplace/seaport"
import type { Address } from "viem"

export function createOrderStore(db: SupabaseClient): OrderStore {
  return {
    async feeConfig(chainId) {
      const { data, error } = await db
        .from("marketplace_fee_config")
        .select("fee_bps, fee_recipient")
        .eq("chain_id", chainId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return { feeBps: Number(data.fee_bps), feeRecipient: data.fee_recipient as Address }
    },
    async save(row: OrderRow) {
      const { data, error } = await db.rpc("seaport_save_order", { p_order: row })
      if (error) throw error
      return String(data)
    },
  }
}

export type OrderErrorResponse = { status: number; body: { error: string; code: string } }

/** Maps a rejection to a response. Unknown errors are 500s with no detail. */
export function orderErrorResponse(e: unknown): OrderErrorResponse {
  if (e instanceof OrderValidationError) {
    return { status: e.code === "format" ? 400 : 422, body: { error: e.message, code: e.code } }
  }
  const pg = e as { code?: unknown; message?: unknown } | null
  if (pg && pg.code === "42501") return { status: 403, body: { error: "Wallet does not own this token", code: "owner" } }
  if (pg && pg.code === "22023") return { status: 422, body: { error: String(pg.message ?? "Invalid order"), code: "rejected" } }
  return { status: 500, body: { error: "Could not save the order", code: "internal" } }
}
