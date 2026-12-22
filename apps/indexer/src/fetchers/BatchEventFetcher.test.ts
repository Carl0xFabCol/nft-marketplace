import { describe, expect, it, vi } from "vitest"

vi.mock("../config/env", () => ({
  env: { batchSize: 1000, maxParallelRequests: 1 },
}))

import { encodeEventTopics, erc721Abi, type Address } from "viem"
import { BatchEventFetcher } from "./BatchEventFetcher"
import type { ContractConfig } from "../types/indexer.types"

const collectionAddress = "0xd71331443968a9d958a5c5089cf74051f7b9d7e2" as Address
const coreAddress = "0x8dDbd93EaD1766a1Fe98DE55D68a7B8529B5f079" as Address

function contract(name: string, address: Address): ContractConfig {
  return { name, address, abi: [], events: ["Transfer"] }
}

describe("BatchEventFetcher.fetchEventsForContracts", () => {
  it("skips contracts whose fromBlock is after the chunk end instead of requesting an inverted range", async () => {
    const getContractEvents = vi.fn(async ({ address, fromBlock, toBlock }: { address: Address; fromBlock: bigint; toBlock: bigint }) => {
      if (fromBlock > toBlock) {
        throw new Error("invalid block range params")
      }
      if (address === coreAddress) {
        throw new Error("core contract should have been skipped")
      }
      return []
    })

    const fetcher = new BatchEventFetcher({ name: "stub", getContractEvents } as never, 1000, 2)

    const events = await fetcher.fetchEventsForContracts(
      [
        // Collection starts earlier, so it defines the chunk range...
        { contract: contract("nft", collectionAddress), fromBlock: 100n },
        // ...but the static contract's cursor is already ahead of this chunk.
        { contract: contract("core", coreAddress), fromBlock: 200n },
      ],
      150n,
    )

    expect(events).toEqual([])
    expect(getContractEvents).toHaveBeenCalledTimes(1)
    expect(getContractEvents).toHaveBeenCalledWith(
      expect.objectContaining({ address: collectionAddress, fromBlock: 100n, toBlock: 150n }),
    )
  })
})

describe("BatchEventFetcher.fetchChunk (IDX-8)", () => {
  it("fetches exactly one range, clamps each contract to its own fromBlock and returns events sorted", async () => {
    const ev = (block: bigint, logIndex: number) => ({ blockNumber: block, logIndex })
    const getContractEvents = vi.fn(async () => [])
    const fetcher = new BatchEventFetcher({ name: "stub", getContractEvents } as never, 10, 2)
    // Reach into the decode step: stub fetchContractEvents to return unsorted events per contract.
    const perContract = vi
      .spyOn(fetcher as never as { fetchContractEvents: (...a: unknown[]) => Promise<unknown[]> }, "fetchContractEvents")
      .mockImplementation(async (c: unknown) => ((c as ContractConfig).name === "nft" ? [ev(150n, 3), ev(120n, 0)] : [ev(150n, 1)]))

    const events = await fetcher.fetchChunk(
      [
        { contract: contract("nft", collectionAddress), fromBlock: 100n },
        { contract: contract("core", coreAddress), fromBlock: 140n },
      ],
      101n,
      5000n,
    )

    // One call per contract for the whole [101, 5000] range: no further chunking despite batchSize 10.
    expect(perContract.mock.calls.map((c) => [(c[0] as ContractConfig).name, c[1], c[2]])).toEqual([
      ["nft", 101n, 5000n],
      ["core", 140n, 5000n],
    ])
    expect(events.map((e) => `${e.blockNumber}:${e.logIndex}`)).toEqual(["120:0", "150:1", "150:3"])
  })
})

describe("BatchEventFetcher grouping", () => {
  const A = "0x00000000000000000000000000000000000000aa" as Address
  const B = "0x00000000000000000000000000000000000000bb" as Address
  const LATE = "0x00000000000000000000000000000000000000cc" as Address
  const nft = (address: Address): ContractConfig => ({ name: "nft", address, abi: erc721Abi, events: ["Transfer"] })
  const log = (address: Address, block: bigint) => ({
    address,
    topics: encodeEventTopics({ abi: erc721Abi, eventName: "Transfer", args: { from: A, to: B, tokenId: 1n } }),
    data: "0x",
    blockNumber: block,
    blockTimestamp: 1790000000n,
    transactionHash: `0x${"ab".repeat(32)}`,
    logIndex: Number(block),
  })
  const requests = [
    { contract: nft(A), fromBlock: 90n },
    { contract: nft(B), fromBlock: 100n },
    { contract: nft(LATE), fromBlock: 120n },
  ]

  it("reads the collections that start at the same block in one call, and tells their events apart", async () => {
    // The RPC may return checksummed addresses; events keep the requested casing.
    const getContractEvents = vi.fn(async ({ address }: { address: Address | Address[] }) =>
      Array.isArray(address) ? [log(B.toUpperCase().replace("0X", "0x") as Address, 105n), log(A, 101n)] : [log(LATE, 130n)],
    )
    const fetcher = new BatchEventFetcher({ name: "stub", getContractEvents } as never, 1000, 2)

    const events = await fetcher.fetchChunk(requests, 100n, 200n)

    expect(getContractEvents.mock.calls.map(([call]) => call)).toEqual([
      expect.objectContaining({ address: [A, B], fromBlock: 100n, toBlock: 200n, eventName: "Transfer" }),
      expect.objectContaining({ address: LATE, fromBlock: 120n, toBlock: 200n, eventName: "Transfer" }),
    ])
    expect(events.map((e) => [e.contractAddress, e.blockNumber])).toEqual([[A, 101n], [B, 105n], [LATE, 130n]])
  })

  it("reads each contract on its own when the RPC refuses the group", async () => {
    const getContractEvents = vi.fn(async ({ address }: { address: Address | Address[] }) => {
      if (Array.isArray(address)) throw new Error("query returned more than 10000 results")
      return [log(address, 101n)]
    })
    const fetcher = new BatchEventFetcher({ name: "stub", getContractEvents } as never, 1000, 2)

    const events = await fetcher.fetchChunk(requests.slice(0, 2), 100n, 200n)
    expect(events.map((e) => e.contractAddress).sort()).toEqual([A, B])
  })
})
