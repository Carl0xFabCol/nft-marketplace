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
  it("is live on the data chain (Sepolia) since C5", () => {
    expect(demoCollectionState(DATA_CHAIN_ID)).toEqual({ status: "live", address: "0x90C940286c81626d0e10c54AE918D207940523b2" })
  })

  it("is not-deployed on a chain without a demo (fail closed)", () => {
    expect(demoCollectionState(1)).toEqual({ status: "not-deployed", chainName: "chain 1" })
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
    expect(isDemoCollection(demoCollectionState(1), DEMO)).toBe(false)
  })
})
