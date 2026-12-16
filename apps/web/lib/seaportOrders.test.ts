import { describe, expect, it, vi } from "vitest"
import { OrderValidationError, type OrderRow } from "@marketplace/seaport"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createOrderStore, orderErrorResponse } from "./seaportOrders"

describe("orderErrorResponse", () => {
  it("maps validation, database and unknown errors", () => {
    expect(orderErrorResponse(new OrderValidationError("fee", "fee too low"))).toEqual({ status: 422, body: { error: "fee too low", code: "fee" } })
    expect(orderErrorResponse(new OrderValidationError("format", "invalid salt")).status).toBe(400)
    expect(orderErrorResponse({ code: "42501", message: "Forbidden" })).toMatchObject({ status: 403, body: { code: "owner" } })
    expect(orderErrorResponse({ code: "22023", message: "Invalid order: expired" })).toMatchObject({ status: 422, body: { error: "Invalid order: expired" } })
    expect(orderErrorResponse(new Error("connection reset"))).toEqual({ status: 500, body: { error: "Could not save the order", code: "internal" } })
  })
})

describe("createOrderStore", () => {
  it("reads the fee config and saves through the database function", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { fee_bps: 100, fee_recipient: "0x00000000000000000000000000000000000000fe" }, error: null })
    const eq = vi.fn(() => ({ maybeSingle }))
    const select = vi.fn(() => ({ eq }))
    const rpc = vi.fn().mockResolvedValue({ data: "uuid-1", error: null })
    const db = { from: vi.fn(() => ({ select })), rpc } as unknown as SupabaseClient
    const store = createOrderStore(db)

    expect(await store.feeConfig(99901)).toEqual({ feeBps: 100, feeRecipient: "0x00000000000000000000000000000000000000fe" })
    expect(eq).toHaveBeenCalledWith("chain_id", 99901)
    const row = { chain_id: 99901 } as OrderRow
    expect(await store.save(row)).toBe("uuid-1")
    expect(rpc).toHaveBeenCalledWith("seaport_save_order", { p_order: row })
  })

  it("returns null for a chain without config and rethrows database errors", async () => {
    const maybeSingle = vi.fn().mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: null, error: { code: "XX000" } })
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) } as unknown as SupabaseClient
    const store = createOrderStore(db)
    expect(await store.feeConfig(1)).toBeNull()
    await expect(store.feeConfig(1)).rejects.toEqual({ code: "XX000" })
  })
})
