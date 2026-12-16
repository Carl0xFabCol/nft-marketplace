import type { SupabaseClient } from "@supabase/supabase-js"
import { env } from "../config/env"
import { logger } from "../utils/logger"

// Writes for the Seaport order book (S3). Every call goes through a
// service-role database function that is safe to replay.

export type FulfillmentRecord = {
  orderHash: string
  units: bigint
  collectionAddress: string
  tokenId: string
  seller: string
  buyer: string
  priceWei: string
  txHash: string
  logIndex: number
  createdAt: Date
}

export class SeaportRepository {
  constructor(private supabase: SupabaseClient) {}

  private async call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.supabase.rpc(fn, args)
    if (error) {
      logger.error({ error, fn, args }, "❌ Seaport order book write failed")
      throw error
    }
    return data as T
  }

  /** Returns false when the order is not one of ours. */
  recordFulfillment(r: FulfillmentRecord): Promise<boolean> {
    return this.call<boolean>("seaport_record_fulfillment", {
      p_chain_id: env.chainId,
      p_order_hash: r.orderHash.toLowerCase(),
      p_units: r.units.toString(),
      p_collection_address: r.collectionAddress.toLowerCase(),
      p_token_id: r.tokenId,
      p_seller: r.seller.toLowerCase(),
      p_buyer: r.buyer.toLowerCase(),
      p_price_wei: r.priceWei,
      p_tx_hash: r.txHash.toLowerCase(),
      p_log_index: r.logIndex,
      p_created_at: r.createdAt.toISOString(),
    })
  }

  recordCancel(orderHash: string, txHash: string): Promise<boolean> {
    return this.call<boolean>("seaport_record_cancel", {
      p_chain_id: env.chainId,
      p_order_hash: orderHash.toLowerCase(),
      p_tx_hash: txHash.toLowerCase(),
    })
  }

  recordCounter(offerer: string, newCounter: bigint): Promise<number> {
    return this.call<number>("seaport_record_counter", {
      p_chain_id: env.chainId,
      p_offerer: offerer.toLowerCase(),
      p_new_counter: newCounter.toString(),
    })
  }

  recordTransfer(collectionAddress: string, tokenId: string, newOwner: string): Promise<number> {
    return this.call<number>("seaport_record_transfer", {
      p_chain_id: env.chainId,
      p_collection_address: collectionAddress.toLowerCase(),
      p_token_id: tokenId,
      p_new_owner: newOwner.toLowerCase(),
    })
  }

  expireOrders(): Promise<number> {
    return this.call<number>("seaport_expire_orders", {})
  }
}
