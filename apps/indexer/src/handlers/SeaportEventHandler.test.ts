// S3: Seaport events over the real config, fetcher decode path, registry,
// handlers and repository, on a recording fake supabase client.
import { describe, expect, it, vi } from "vitest"

vi.mock("../config/env", () => ({ env: { chainId: 99901, batchSize: 1000, maxParallelRequests: 1 } }))

import { encodeAbiParameters, encodeEventTopics, getAbiItem, zeroAddress, type Address, type Hex } from "viem"
import { ItemType, seaportAbi } from "@marketplace/seaport"
import { SEAPORT_1_6_ADDRESS } from "@marketplace/shared"
import { CONTRACTS_TO_INDEX, SEAPORT_ENABLED } from "../config/contracts.config"
import { BatchEventFetcher } from "../fetchers/BatchEventFetcher"
import { HandlerRegistry } from "./HandlerRegistry"
import { createSeaportEventHandlers, describeFulfillment, type OrderFulfilledArgs } from "./SeaportEventHandler"
import { createTransferHandler } from "./TransferHandler"
import { SeaportRepository } from "../persistence/SeaportRepository"
import { ActivityRepository } from "../persistence/ActivityRepository"
import { NFTRepository } from "../persistence/NFTRepository"
import { createRecordingSupabase } from "../test-utils/recordingSupabase"
import { BUYER, COLLECTION, SELLER, TS, makeEvent, stubMetadataFetcher } from "../test-utils/harness"
import type { RawContractEvent } from "../types/indexer.types"

const WHYPE = "0xba876237b0f021a6c6d852d6c26e107997cc5e81" as Address
const SAFE = "0x000000000000000000000000000000000000fee1" as Address
const HASH = ("0x" + "11".repeat(32)) as Hex
const ONE = 10n ** 18n

const listingFill: OrderFulfilledArgs = {
  orderHash: HASH,
  offerer: SELLER,
  zone: zeroAddress,
  recipient: BUYER,
  offer: [{ itemType: ItemType.ERC721, token: COLLECTION, identifier: 7n, amount: 1n }],
  consideration: [
    { itemType: ItemType.NATIVE, token: zeroAddress, identifier: 0n, amount: (ONE * 99n) / 100n, recipient: SELLER },
    { itemType: ItemType.NATIVE, token: zeroAddress, identifier: 0n, amount: ONE / 100n, recipient: SAFE },
  ],
}

const collectionOfferFill: OrderFulfilledArgs = {
  orderHash: HASH,
  offerer: BUYER,
  zone: zeroAddress,
  recipient: SELLER,
  offer: [{ itemType: ItemType.ERC20, token: WHYPE, identifier: 0n, amount: 2n * ONE }],
  consideration: [
    { itemType: ItemType.ERC721, token: COLLECTION, identifier: 42n, amount: 1n, recipient: BUYER },
    { itemType: ItemType.ERC20, token: WHYPE, identifier: 0n, amount: (2n * ONE) / 100n, recipient: SAFE },
  ],
}

function wire() {
  const sb = createRecordingSupabase()
  const repo = new SeaportRepository(sb.client)
  const registry = new HandlerRegistry()
  registry.registerAll([...createSeaportEventHandlers(repo), createTransferHandler(new ActivityRepository(sb.client), new NFTRepository(sb.client), stubMetadataFetcher as never, repo)])
  return { sb, registry }
}

describe("Seaport-only chain config (Elysium mainnet)", () => {
  it("indexes Seaport and no legacy contracts", () => {
    expect(SEAPORT_ENABLED).toBe(true)
    expect(CONTRACTS_TO_INDEX.map((c) => [c.name, c.address])).toEqual([["seaport", SEAPORT_1_6_ADDRESS]])
    expect(CONTRACTS_TO_INDEX[0].events).toEqual(["OrderFulfilled", "OrderCancelled", "CounterIncremented"])
  })
})

describe("describeFulfillment", () => {
  it("reads a listing fill: seller is the offerer, price is every payment", () => {
    expect(describeFulfillment(listingFill)).toEqual({ collection: COLLECTION, tokenId: 7n, seller: SELLER, buyer: BUYER, price: ONE, units: 1n })
  })

  it("reads an offer fill: buyer is the offerer, price is the offered amount", () => {
    expect(describeFulfillment(collectionOfferFill)).toEqual({ collection: COLLECTION, tokenId: 42n, seller: SELLER, buyer: BUYER, price: 2n * ONE, units: 1n })
  })

  it("ignores fills with no ERC-721", () => {
    expect(describeFulfillment({ ...listingFill, offer: [{ itemType: ItemType.ERC1155, token: COLLECTION, identifier: 1n, amount: 5n }] })).toBeNull()
  })
})

describe("Seaport handlers", () => {
  it("OrderFulfilled calls seaport_record_fulfillment with exact wei and the event identity", async () => {
    const { sb, registry } = wire()
    await registry.dispatch(makeEvent("seaport", "OrderFulfilled", collectionOfferFill, { logIndex: 5 }))
    expect(sb.rpcs).toEqual([
      expect.objectContaining({
        fn: "seaport_record_fulfillment",
        args: {
          p_chain_id: 99901,
          p_order_hash: HASH,
          p_units: "1",
          p_collection_address: COLLECTION,
          p_token_id: "42",
          p_seller: SELLER,
          p_buyer: BUYER,
          p_price_wei: "2000000000000000000",
          p_tx_hash: "0x" + "aa".repeat(32),
          p_log_index: 5,
          p_created_at: new Date(TS * 1000).toISOString(),
        },
      }),
    ])
  })

  it("OrderCancelled and CounterIncremented call their writers", async () => {
    const { sb, registry } = wire()
    await registry.dispatch(makeEvent("seaport", "OrderCancelled", { orderHash: HASH, offerer: SELLER, zone: zeroAddress }))
    await registry.dispatch(makeEvent("seaport", "CounterIncremented", { newCounter: 3n, offerer: SELLER }))
    expect(sb.rpcs.map((r) => [r.fn, r.args])).toEqual([
      ["seaport_record_cancel", { p_chain_id: 99901, p_order_hash: HASH, p_tx_hash: "0x" + "aa".repeat(32) }],
      ["seaport_record_counter", { p_chain_id: 99901, p_offerer: SELLER, p_new_counter: "3" }],
    ])
  })

  it("a transfer updates Seaport listings for the new owner; a mint does not", async () => {
    const { sb, registry } = wire()
    await registry.dispatch({ ...makeEvent("nft", "Transfer", { from: zeroAddress, to: SELLER, tokenId: 7n }), contractAddress: COLLECTION })
    await registry.dispatch({ ...makeEvent("nft", "Transfer", { from: SELLER, to: BUYER, tokenId: 7n }), contractAddress: COLLECTION })
    expect(sb.rpcs.filter((r) => r.fn === "seaport_record_transfer").map((r) => r.args)).toEqual([
      { p_chain_id: 99901, p_collection_address: COLLECTION, p_token_id: "7", p_new_owner: BUYER },
    ])
  })

  it("a database error stops the run so the block is retried", async () => {
    const { sb, registry } = wire()
    sb.setRpcResponder(() => ({ data: null, error: { code: "XX000", message: "down" } }))
    await expect(registry.dispatch(makeEvent("seaport", "OrderFulfilled", listingFill))).rejects.toMatchObject({ code: "XX000" })
  })
})

describe("decode path", () => {
  it("BatchEventFetcher decodes a real OrderFulfilled log into the handler's args", async () => {
    const event = getAbiItem({ abi: seaportAbi, name: "OrderFulfilled" })
    const topics = encodeEventTopics({ abi: seaportAbi, eventName: "OrderFulfilled", args: { offerer: SELLER, zone: zeroAddress } })
    const nonIndexed = event.inputs.filter((i) => !i.indexed)
    const data = encodeAbiParameters(nonIndexed, [listingFill.orderHash, listingFill.recipient, listingFill.offer, listingFill.consideration])
    const log: RawContractEvent = { address: SEAPORT_1_6_ADDRESS, topics: topics as Hex[], data, blockNumber: 10n, logIndex: 0, transactionHash: ("0x" + "bb".repeat(32)) as Hex, blockTimestamp: BigInt(TS) }

    const provider = {
      name: "fake",
      getContractEvents: async () => [log],
    }
    const fetcher = new BatchEventFetcher(provider as never, 1000, 1)
    const events = await fetcher.fetchChunk([{ contract: CONTRACTS_TO_INDEX[0], fromBlock: 0n }], 0n, 20n)
    expect(events).toHaveLength(1)
    expect(events[0].eventName).toBe("OrderFulfilled")
    const lower = (f: ReturnType<typeof describeFulfillment>) => f && { ...f, collection: f.collection.toLowerCase(), seller: f.seller.toLowerCase(), buyer: f.buyer.toLowerCase() }
    expect(lower(describeFulfillment(events[0].args as unknown as OrderFulfilledArgs))).toEqual(describeFulfillment(listingFill))
  })
})
