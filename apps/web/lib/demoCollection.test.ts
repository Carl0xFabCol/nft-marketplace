import { describe, expect, it, vi } from "vitest"

const DEMO = "0x00000000000000000000000000000000000000De"

vi.mock("@marketplace/contracts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@marketplace/contracts")>()
  return {
    ...actual,
    getDemoCollectionAddress: (chainId: number) => (chainId === 99801 ? DEMO : actual.getDemoCollectionAddress(chainId)),
  }
})

const { demoCollectionState, isDemoCollection } = await import("./demoCollection")
const { DATA_CHAIN_ID } = await import("./chainGuard")

describe("demoCollectionState", () => {
  it("is not-deployed on the data chain (Sepolia) until C4/C5", () => {
    expect(demoCollectionState(DATA_CHAIN_ID)).toEqual({ status: "not-deployed", chainName: "Sepolia" })
  })

  it("is live where a demo address resolves", () => {
    expect(demoCollectionState(99801)).toEqual({ status: "live", address: DEMO })
  })
})

describe("isDemoCollection", () => {
  it("matches the live demo case-insensitively", () => {
    const live = demoCollectionState(99801)
    expect(isDemoCollection(live, DEMO.toLowerCase())).toBe(true)
    expect(isDemoCollection(live, "0x0000000000000000000000000000000000000001")).toBe(false)
  })

  it("never matches while not deployed", () => {
    expect(isDemoCollection(demoCollectionState(DATA_CHAIN_ID), DEMO)).toBe(false)
  })
})
