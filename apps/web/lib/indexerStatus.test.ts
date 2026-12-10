import { describe, expect, it } from "vitest"
import { STALLED_MIN_LAG, SYNCED_MAX_LAG, indexerStatusView } from "./indexerStatus"

const view = (indexedBlock: string | null, headBlock: string | null) => indexerStatusView({ indexedBlock, headBlock })

describe("indexerStatusView", () => {
  it("is unknown without a payload or with a missing side", () => {
    expect(indexerStatusView(null).health).toBe("unknown")
    expect(view(null, "100").health).toBe("unknown")
    expect(view("100", null).health).toBe("unknown")
    expect(view("100", null).lag).toBeNull()
  })

  it("rejects malformed block numbers", () => {
    expect(view("-1", "100").health).toBe("unknown")
    expect(view("1e3", "100").health).toBe("unknown")
  })

  it("is synced within the confirmation window", () => {
    const v = view("12305000", "12305012")
    expect(v.health).toBe("synced")
    expect(v.lag).toBe(BigInt(12))
    expect(view("1000", String(1000 + SYNCED_MAX_LAG)).health).toBe("synced")
  })

  it("is behind past the window and stalled far past it", () => {
    expect(view("1000", String(1000 + SYNCED_MAX_LAG + 1)).health).toBe("behind")
    expect(view("1000", String(1000 + STALLED_MIN_LAG - 1)).health).toBe("behind")
    expect(view("1000", String(1000 + STALLED_MIN_LAG)).health).toBe("stalled")
  })

  it("clamps a cursor ahead of the RPC's head (lagging RPC node) to lag 0", () => {
    const v = view("1005", "1000")
    expect(v.lag).toBe(BigInt(0))
    expect(v.health).toBe("synced")
  })

  it("keeps exact values past 2^53", () => {
    expect(view("9007199254740993", "9007199254740999").lag).toBe(BigInt(6))
  })
})
