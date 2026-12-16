import type { Address, Hex } from "viem"
import { describeFulfillment, type OrderFulfilledArgs } from "@marketplace/seaport"
import type { IEventHandler } from "./IEventHandler"
import type { ParsedEvent } from "../types/indexer.types"
import type { SeaportRepository } from "../persistence/SeaportRepository"
import { logger } from "../utils/logger"

// ═══════════════════════════════════════════════════════════════════════════════
// SEAPORT EVENT HANDLERS (S3)
// ═══════════════════════════════════════════════════════════════════════════════
// Seaport is shared with other marketplaces. The database functions ignore
// order hashes that are not in seaport_orders, so foreign fills and cancels
// cost one cheap lookup and write nothing.

export { describeFulfillment, type OrderFulfilledArgs }

export class OrderFulfilledHandler implements IEventHandler<OrderFulfilledArgs> {
  readonly contractName = "seaport"
  readonly eventName = "OrderFulfilled"

  constructor(private repo: SeaportRepository) {}

  async handle(event: ParsedEvent<OrderFulfilledArgs>): Promise<void> {
    const f = describeFulfillment(event.args)
    if (!f) return
    const ours = await this.repo.recordFulfillment({
      orderHash: event.args.orderHash,
      units: f.units,
      collectionAddress: f.collection,
      tokenId: f.tokenId.toString(),
      seller: f.seller,
      buyer: f.buyer,
      priceWei: f.price.toString(),
      txHash: event.transactionHash,
      logIndex: event.logIndex,
      createdAt: new Date(event.blockTimestamp * 1000),
    })
    if (ours) {
      logger.info({ orderHash: event.args.orderHash, collection: f.collection, tokenId: f.tokenId.toString(), price: f.price.toString() }, "💰 Seaport order filled")
    }
  }
}

interface OrderCancelledArgs {
  orderHash: Hex
  offerer: Address
  zone: Address
}

export class OrderCancelledHandler implements IEventHandler<OrderCancelledArgs> {
  readonly contractName = "seaport"
  readonly eventName = "OrderCancelled"

  constructor(private repo: SeaportRepository) {}

  async handle(event: ParsedEvent<OrderCancelledArgs>): Promise<void> {
    await this.repo.recordCancel(event.args.orderHash, event.transactionHash)
  }
}

interface CounterIncrementedArgs {
  newCounter: bigint
  offerer: Address
}

export class CounterIncrementedHandler implements IEventHandler<CounterIncrementedArgs> {
  readonly contractName = "seaport"
  readonly eventName = "CounterIncremented"

  constructor(private repo: SeaportRepository) {}

  async handle(event: ParsedEvent<CounterIncrementedArgs>): Promise<void> {
    await this.repo.recordCounter(event.args.offerer, event.args.newCounter)
  }
}

export function createSeaportEventHandlers(repo: SeaportRepository): IEventHandler<any>[] {
  return [new OrderFulfilledHandler(repo), new OrderCancelledHandler(repo), new CounterIncrementedHandler(repo)]
}
