import { unstable_cache } from "next/cache"
import { formatLog, numberToHex, parseEventLogs, toEventSelector, type Hex, type PublicClient } from "viem"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { poolManagerAbi, UNISWAP } from "@/lib/uniswap/contracts"
import { poolId } from "@/lib/uniswap/pools"
import { listedPoolKeys } from "@/lib/uniswap/swap"
import { WEEK, type History, type Trade } from "@/lib/uniswap/trades"
import { chainClient, historyClient } from "@/services/chain"

// No public node gives a week of events. One of them searches the last day and a half in one call,
// and forgets what is older; the other one remembers everything, but 1,000 blocks at a time and only
// a few times a minute. So the past is kept in stretches of blocks as it goes by, and the stretches
// that nobody was here to keep are filled in little by little, newest first.

/** Sepolia makes a block every 12 seconds, or skips it. */
const BLOCK_SECONDS = 12
const STRETCH = 1000
/** What the first node searches in one call. */
const RECENT = 9000
/** Older stretches looked for each time. */
const FILL_IN = 3
/** Blocks this far from the head do not change. */
const FINAL_AFTER = 64

const LISTED = listedPoolKeys().map(poolId)

const TOPICS = poolManagerAbi.map((event) => toEventSelector(event))

/** The swaps of some pools between two blocks, and when they opened. Both events have the pool in the same place. */
async function readTrades(client: PublicClient, ids: Hex[], from: number, to: number): Promise<Trade[]> {
  const found = await client.request({
    method: "eth_getLogs",
    params: [{ address: UNISWAP.poolManager, topics: [TOPICS, ids], fromBlock: numberToHex(from), toBlock: numberToHex(to) }],
  })
  const logs = parseEventLogs({ abi: poolManagerAbi, logs: found.map((log) => formatLog(log)) })
  return Promise.all(logs.map(async ({ eventName, blockNumber, blockTimestamp, args }): Promise<Trade> => ({
    pool: args.id,
    block: Number(blockNumber),
    // Not every node puts it in the event.
    time: Number(blockTimestamp ?? (await client.getBlock({ blockNumber: blockNumber! })).timestamp),
    amount0: eventName === "Swap" ? Number(args.amount0) : 0,
    amount1: eventName === "Swap" ? Number(args.amount1) : 0,
    tick: (2 * Math.log(Number(args.sqrtPriceX96) / 2 ** 96)) / Math.log(1.0001),
  })))
}

/** Already read, on their way to be kept. */
const fresh = new Map<number, Trade[]>()
let left = 0

/** Kept between visits and deployments: the past does not change. What throws is not kept. */
const keep = unstable_cache(async (start: number) => {
  const read = fresh.get(start)
  if (read) return read
  if (left <= 0) throw new Error("Later")
  left--
  return readTrades(chainClient, LISTED, start, start + STRETCH - 1)
}, ["swaps-and-openings", String(DATA_CHAIN_ID), LISTED.join()])

/** The same, for as long as this server lives. */
const kept = new Map<number, Trade[]>()

export const TradeService = {
  /** The swaps of the last week in the pools of the app, or as many of the last days as are known. */
  async getHistory(): Promise<History> {
    const head = await historyClient.getBlock()
    const [last, now] = [Number(head.number), Number(head.timestamp)]
    const recent = await readTrades(historyClient, LISTED, last - RECENT, last).catch((error) => {
      console.error("Recent swaps unavailable:", error instanceof Error ? error.name : error)
      return null
    })
    if (!recent) return { trades: [], since: now, now }

    // The first stretch that is not whole among the recent blocks, and the first of the week.
    const newest = Math.ceil((last - RECENT) / STRETCH) * STRETCH
    const oldest = Math.floor((last - WEEK / BLOCK_SECONDS) / STRETCH) * STRETCH
    for (const start of kept.keys()) if (start < oldest) kept.delete(start)
    fresh.clear()
    for (let start = newest; start + STRETCH <= last - FINAL_AFTER; start += STRETCH) {
      fresh.set(start, recent.filter(({ block }) => block >= start && block < start + STRETCH))
    }
    left = FILL_IN

    const wanted = [...fresh.keys()]
    for (let start = newest - STRETCH; start >= oldest; start -= STRETCH) wanted.push(start)
    await Promise.all(wanted.filter((start) => !kept.has(start)).map((start) => keep(start).then((trades) => kept.set(start, trades), () => {})))

    const older: Trade[][] = []
    let from = last - RECENT
    for (let start = newest - STRETCH; start >= oldest && kept.has(start); start -= STRETCH) {
      const edge = from
      older.push(kept.get(start)!.filter(({ block }) => block < edge))
      from = start
    }
    // Skipped blocks make this time longer than it says, never shorter.
    return { trades: [...older.reverse().flat(), ...recent], since: now - (last - from) * BLOCK_SECONDS, now }
  },

  /** The swaps of the last day and a half in any other pool. */
  async getPoolHistory(id: Hex): Promise<History> {
    const head = await historyClient.getBlock()
    const [last, now] = [Number(head.number), Number(head.timestamp)]
    try {
      return { trades: await readTrades(historyClient, [id], last - RECENT, last), since: now - RECENT * BLOCK_SECONDS, now }
    } catch (error) {
      console.error("Swaps of a pool unavailable:", error instanceof Error ? error.name : error)
      return { trades: [], since: now, now }
    }
  },
}
