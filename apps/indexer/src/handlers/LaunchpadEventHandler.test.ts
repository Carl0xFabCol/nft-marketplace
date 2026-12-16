// S5: standalone LaunchPad on a Seaport chain.
import { describe, expect, it, vi } from "vitest"

vi.mock("../config/env", () => ({ env: { chainId: 99901, batchSize: 1000, maxParallelRequests: 1 } }))

import { ActivityRepository } from "../persistence/ActivityRepository"
import { CollectionsRepository } from "../persistence/CollectionsRepository"
import { HandlerRegistry } from "./HandlerRegistry"
import { createLaunchpadEventHandlers } from "./LaunchpadEventHandler"
import { createRecordingSupabase } from "../test-utils/recordingSupabase"
import { activityUniqueResponder } from "../test-utils/recordingSupabase"
import { COLLECTION, SELLER, TS, makeEvent } from "../test-utils/harness"

const LAUNCHPAD = "0x00000000000000000000000000000000000001a0"

describe("CollectionDeployed", () => {
  it("adds the collection with its ERC-2981 royalty, unverified, starting at its block", async () => {
    const sb = createRecordingSupabase(activityUniqueResponder())
    const metadata = { getRoyaltyBps: vi.fn(async () => 500) }
    const registry = new HandlerRegistry()
    registry.registerAll(createLaunchpadEventHandlers(new ActivityRepository(sb.client), new CollectionsRepository(sb.client), metadata as never))

    await registry.dispatch(makeEvent("launchpad", "CollectionDeployed", { collection: COLLECTION, creator: SELLER, name: "Elysium Cats", symbol: "ECAT" }, { block: 1234n }))

    expect(metadata.getRoyaltyBps).toHaveBeenCalledWith(COLLECTION)
    expect(sb.payloads("collections", "upsert")).toEqual([
      expect.objectContaining({
        contract_address: COLLECTION,
        chain_id: 99901,
        creator_wallet: SELLER,
        name: "Elysium Cats",
        symbol: "ECAT",
        royalty_fee: 500,
        is_verified: false,
        deployed_at: 1234,
        indexer_block: 1234,
      }),
    ])
    expect(sb.payloads("activity", "upsert")).toEqual([expect.objectContaining({ event: "COLLECTION_REGISTERED", source_contract: "launchpad", created_at: new Date(TS * 1000) })])
  })
})

describe("config with a standalone LaunchPad", () => {
  it("indexes Seaport and the LaunchPad on Elysium mainnet", async () => {
    vi.resetModules()
    vi.doMock("@marketplace/contracts", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@marketplace/contracts")>()),
      getStandaloneLaunchpad: (chainId: number) => (chainId === 99901 ? { address: LAUNCHPAD, deployBlock: 100n } : undefined),
    }))
    const { CONTRACTS_TO_INDEX, LAUNCHPAD_ENABLED } = await import("../config/contracts.config")
    vi.doUnmock("@marketplace/contracts")
    expect(LAUNCHPAD_ENABLED).toBe(true)
    expect(CONTRACTS_TO_INDEX.map((c) => [c.name, c.address, c.events])).toEqual([
      ["seaport", "0x0000000000000068F116a894984e2DB1123eB395", ["OrderFulfilled", "OrderCancelled", "CounterIncremented"]],
      ["launchpad", LAUNCHPAD, ["CollectionDeployed"]],
    ])
  })
})
