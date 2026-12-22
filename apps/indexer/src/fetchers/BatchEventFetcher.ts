import { decodeEventLog, type Address } from "viem"
import pMap from "p-map"
import type { IEventFetcher } from "./IEventFetcher"
import type { IRpcProvider } from "../providers/IRpcProvider"
import type { ContractFetchRequest, ParsedEvent, RawContractEvent } from "../types/indexer.types"
import { BlockRangeUtil } from "../utils/BlockRange"
import { logger, loggerHelpers } from "../utils/logger"
import { env } from "../config/env"

// ═══════════════════════════════════════════════════════════════════════════════
// BATCH EVENT FETCHER
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * High-performance event fetcher that implements batching and parallelization.
 *
 * Features:
 * - Splits large block ranges into configurable chunks
 * - Fetches events from multiple contracts in parallel
 * - Decodes raw events into typed ParsedEvent objects
 * - Sorts events chronologically (by block number and log index)
 * - Structured logging with performance metrics
 */
/** Max distinct blocks whose timestamps are kept for the getBlock fallback (IDX-9). */
const BLOCK_TIMESTAMP_CACHE_SIZE = 1024
/** Max addresses in one eth_getLogs; public RPCs reject longer filters. */
const MAX_ADDRESSES_PER_CALL = 100

/** Contracts that differ only in their address, read together from the same block. */
interface ContractGroup {
  name: string
  addresses: Address[]
  abi: readonly unknown[]
  events: readonly string[]
  fromBlock: bigint
}

export class BatchEventFetcher implements IEventFetcher {
  private provider: IRpcProvider
  private batchSize: number
  private maxParallelRequests: number
  private blockTimestamps = new Map<bigint, number>()

  constructor(provider: IRpcProvider, batchSize?: number, maxParallelRequests?: number) {
    this.provider = provider
    this.batchSize = batchSize ?? env.batchSize
    this.maxParallelRequests = maxParallelRequests ?? env.maxParallelRequests

    logger.debug(
      {
        provider: provider.name,
        batchSize: this.batchSize,
        maxParallelRequests: this.maxParallelRequests,
      },
      "📦 BatchEventFetcher initialized",
    )
  }

  /**
   * Fetch events from multiple contracts, each with its own fromBlock.
   * This allows dynamically-registered collection contracts to start from
   * their deployment block while static contracts (core, bids) use the
   * global indexer state.
   *
   * Ranges are chunked by the global fromBlock (minimum of all contract
   * fromBlocks), and each contract is fetched from its own fromBlock
   * within each chunk.
   */
  async fetchEventsForContracts(requests: ContractFetchRequest[], toBlock: bigint): Promise<ParsedEvent[]> {
    const startTime = Date.now()

    // Use the minimum fromBlock across all contracts as the range start
    const minFromBlock = requests.reduce(
      (min, req) => (req.fromBlock < min ? req.fromBlock : min),
      requests[0]?.fromBlock ?? 0n,
    )

    // Split large ranges into chunks
    const ranges = BlockRangeUtil.chunk(minFromBlock, toBlock, this.batchSize)

    loggerHelpers.batchProcessing(minFromBlock, toBlock, ranges.length)

    // Fetch events from all contracts across all ranges (parallel)
    const allEvents = await pMap(
      ranges,
      async (range) => {
        return await this.fetchEventsForRange(requests, range.from, range.to)
      },
      { concurrency: 1 }, // Process ranges sequentially to avoid overwhelming RPC
    )

    // Flatten and sort events
    const flatEvents = allEvents.flat()
    const sortedEvents = this.sortEvents(flatEvents)

    const duration = Date.now() - startTime

    const requestCount = requests.length
    logger.info(
      {
        provider: this.provider.name,
        fromBlock: minFromBlock.toString(),
        toBlock: toBlock.toString(),
        contracts: requestCount,
        chunks: ranges.length,
        totalEvents: sortedEvents.length,
        durationMs: duration,
        eventsPerSecond: Math.round((sortedEvents.length / duration) * 1000),
      },
      "✅ Batch event fetching complete",
    )

    return sortedEvents
  }

  /**
   * Fetch and sort the events of a single chunk [fromBlock, toBlock].
   * The orchestrator calls this once per chunk and checkpoints after each one,
   * so at most one chunk of events is held in memory (IDX-8).
   */
  async fetchChunk(requests: ContractFetchRequest[], fromBlock: bigint, toBlock: bigint): Promise<ParsedEvent[]> {
    return this.sortEvents(await this.fetchEventsForRange(requests, fromBlock, toBlock))
  }

  /**
   * Fetch events from all contracts for a specific block range.
   * Each contract uses its own fromBlock, but the range is bounded by
   * the chunk's from/to blocks.
   */
  private async fetchEventsForRange(requests: ContractFetchRequest[], rangeFromBlock: bigint, rangeToBlock: bigint): Promise<ParsedEvent[]> {
    const startTime = Date.now()

    const contractEvents = await pMap(
      this.groupRequests(requests, rangeFromBlock, rangeToBlock),
      (group) => this.fetchGroupEvents(group, rangeToBlock),
      { concurrency: this.maxParallelRequests },
    )

    const flatEvents = contractEvents.flat()
    const duration = Date.now() - startTime

    logger.debug(
      {
        provider: this.provider.name,
        fromBlock: rangeFromBlock.toString(),
        toBlock: rangeToBlock.toString(),
        contracts: requests.length,
        events: flatEvents.length,
        durationMs: duration,
      },
      "📥 Range fetched",
    )

    return flatEvents
  }

  /**
   * One group per kind of contract and start block, so that every NFT collection
   * at the same cursor costs a single eth_getLogs instead of one each.
   */
  private groupRequests(requests: ContractFetchRequest[], rangeFromBlock: bigint, rangeToBlock: bigint): ContractGroup[] {
    const groups: ContractGroup[] = []
    const open = new Map<string, ContractGroup>()
    for (const { contract, fromBlock: ownFromBlock } of requests) {
      // Each contract starts from its own fromBlock, but no further back than the chunk start.
      const fromBlock = ownFromBlock > rangeFromBlock ? ownFromBlock : rangeFromBlock
      // Skip contracts that don't start until after this chunk ends. Querying
      // with fromBlock > toBlock makes the RPC reject the request with
      // "invalid block range params", which would abort the whole iteration.
      if (fromBlock > rangeToBlock) continue

      const key = `${contract.name}:${fromBlock}`
      const group = open.get(key)
      if (group && group.abi === contract.abi && group.addresses.length < MAX_ADDRESSES_PER_CALL) {
        group.addresses.push(contract.address)
        continue
      }
      const created = { name: contract.name, addresses: [contract.address], abi: contract.abi, events: contract.events, fromBlock }
      groups.push(created)
      open.set(key, created)
    }
    return groups
  }

  /** Reads a group; if it is too much for the RPC, reads its contracts one by one. */
  private async fetchGroupEvents(group: ContractGroup, toBlock: bigint): Promise<ParsedEvent[]> {
    if (group.addresses.length === 1) return this.fetchContractEvents(group, group.fromBlock, toBlock)
    try {
      return await this.fetchContractEvents(group, group.fromBlock, toBlock)
    } catch {
      logger.warn({ contract: group.name, addresses: group.addresses.length }, "⚠️  Grouped fetch failed, reading each contract on its own")
      const events: ParsedEvent[] = []
      for (const address of group.addresses) {
        events.push(...(await this.fetchContractEvents({ ...group, addresses: [address] }, group.fromBlock, toBlock)))
      }
      return events
    }
  }

  /**
   * Fetch and parse the events of a group of contracts in a single RPC call.
   * Fetches all events from the block range, then filters by the declared
   * events array in-memory. This reduces RPC calls from N (events)
   * to 1, avoiding rate limit pressure.
   */
  private async fetchContractEvents(contract: ContractGroup, fromBlock: bigint, toBlock: bigint): Promise<ParsedEvent[]> {
    try {
      // Fetch ALL events from this contract in a single eth_getLogs call
      // We filter in-memory by the events array, which is much more efficient
      // than making N separate calls for N event types
      logger.debug(
        {
          contract: contract.name,
          expectedEvents: contract.events?.length || "all",
          fromBlock: fromBlock.toString(),
          toBlock: toBlock.toString(),
        },
        "📡 Fetching all events from contract (single RPC call)",
      )

      // Single RPC call to fetch all events
      const rawEvents = await this.provider.getContractEvents({
        address: contract.addresses.length === 1 ? contract.addresses[0] : contract.addresses,
        abi: contract.abi,
        fromBlock,
        toBlock,
        // A single event is filtered by the RPC (an NFT also emits approvals);
        // several are fetched in one call and filtered below.
        ...(contract.events.length === 1 && { eventName: contract.events[0] }),
      })
      // Events keep the address as it was requested, whatever casing the RPC returns.
      const requested = new Map(contract.addresses.map((address) => [address.toLowerCase(), address]))

      // Filter to only the events we care about (declared in contract.events)
      const targetEvents = new Set(contract.events || [])

      const decodedEvents = rawEvents
        .map((rawEvent) => {
          try {
            const decoded = decodeEventLog({
              abi: contract.abi,
              data: rawEvent.data,
              topics: rawEvent.topics as [`0x${string}`, ...`0x${string}`[]],
            })

            // Filter: only include events that are in our target set
            if (targetEvents.size > 0 && !targetEvents.has(decoded.eventName)) {
              return null
            }

            return {
              contractName: contract.name,
              contractAddress: requested.get(rawEvent.address.toLowerCase()) ?? rawEvent.address,
              eventName: decoded.eventName,
              args: decoded.args as Record<string, unknown>,
              blockNumber: rawEvent.blockNumber,
              blockTimestamp: 0, // resolved below; never left at 0 (IDX-9)
              transactionHash: rawEvent.transactionHash,
              logIndex: rawEvent.logIndex,
              raw: rawEvent,
            }
          } catch (error) {
            logger.warn(
              {
                contractName: contract.name,
                contractAddress: rawEvent.address,
                blockNumber: rawEvent.blockNumber.toString(),
                logIndex: rawEvent.logIndex,
                error: error instanceof Error ? error.message : String(error),
              },
              "⚠️  Failed to parse event, skipping",
            )
            return null
          }
        })
        .filter((event): event is ParsedEvent => event !== null)

      // IDX-9: eth_getLogs does not guarantee blockTimestamp. Elysium returns
      // it, but on an RPC that omits it the old `|| 0` silently wrote 1970.
      const timestamps = await this.readBlockTimestamps(decodedEvents.map((event) => event.raw))
      const parsedEvents = decodedEvents.map((event) => ({ ...event, blockTimestamp: logTimestamp(event.raw) ?? timestamps.get(event.blockNumber)! }))

      logger.debug(
        {
          provider: this.provider.name,
          contract: contract.name,
          fromBlock: fromBlock.toString(),
          toBlock: toBlock.toString(),
          rawEvents: rawEvents.length,
          parsedEvents: parsedEvents.length,
          filteredOut: rawEvents.length - parsedEvents.length,
        },
        "📄 Contract events parsed and filtered",
      )

      return parsedEvents
    } catch (error) {
      logger.error(
        {
          provider: this.provider.name,
          contract: contract.name,
          contractAddress: contract.addresses.join(),
          fromBlock: fromBlock.toString(),
          toBlock: toBlock.toString(),
          error: error instanceof Error ? error.message : String(error),
        },
        "❌ Failed to fetch contract events",
      )

      // Re-throw to allow upper layers to handle (e.g., provider fallback)
      throw error
    }
  }

  /**
   * Timestamps of the blocks whose logs came without one, each block read once
   * and cached. Throws if the RPC does not yield a positive value, so the chunk
   * fails and is retried rather than written with a 1970 date.
   */
  private async readBlockTimestamps(logs: RawContractEvent[]): Promise<Map<bigint, number>> {
    const missing = new Map<bigint, RawContractEvent>()
    for (const log of logs) if (logTimestamp(log) === null) missing.set(log.blockNumber, log)

    const timestamps = new Map<bigint, number>()
    await pMap(
      missing.values(),
      async (log) => {
        const block = log.blockNumber
        let timestamp = this.blockTimestamps.get(block)
        if (timestamp === undefined) {
          timestamp = Number(await this.provider.getBlockTimestamp(block))
          if (!Number.isFinite(timestamp) || timestamp <= 0) {
            throw new Error(`No valid timestamp for block ${block} (log ${log.transactionHash}:${log.logIndex}); refusing to index it with timestamp 0`)
          }
          if (this.blockTimestamps.size >= BLOCK_TIMESTAMP_CACHE_SIZE) {
            const oldest = this.blockTimestamps.keys().next().value
            if (oldest !== undefined) this.blockTimestamps.delete(oldest)
          }
          this.blockTimestamps.set(block, timestamp)
        }
        timestamps.set(block, timestamp)
      },
      { concurrency: this.maxParallelRequests },
    )
    return timestamps
  }

  /**
   * Sort events chronologically: first by block number, then by log index.
   * This ensures events are processed in the order they occurred on-chain.
   */
  private sortEvents(events: ParsedEvent[]): ParsedEvent[] {
    return events.sort((a, b) => {
      // First compare block numbers
      const blockDiff = Number(a.blockNumber - b.blockNumber)
      if (blockDiff !== 0) return blockDiff

      // If same block, compare log indices
      return a.logIndex - b.logIndex
    })
  }

  /**
   * Update the provider (useful when switching between fast/archive providers)
   */
  setProvider(provider: IRpcProvider): void {
    this.provider = provider
    logger.debug({ provider: provider.name }, "🔄 Provider updated")
  }
}

/** The log's own blockTimestamp, or null when the RPC left it out or sent 0. */
function logTimestamp(raw: RawContractEvent): number | null {
  const timestamp = Number(raw.blockTimestamp ?? 0)
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null
}
