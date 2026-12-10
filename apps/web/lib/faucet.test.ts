import { describe, expect, it } from "vitest"
import { faucetState, formatCooldown, msUntilClaim } from "./faucet"

describe("msUntilClaim", () => {
  it("is null until both inputs are known", () => {
    expect(msUntilClaim(undefined, 0)).toBeNull()
    expect(msUntilClaim(BigInt(0), null)).toBeNull()
  })

  it("is 0 for a wallet that never claimed", () => {
    expect(msUntilClaim(BigInt(0), 1_700_000_000_000)).toBe(0)
  })

  it("counts down to the next claim and clamps at 0", () => {
    expect(msUntilClaim(BigInt(1_700_000_060), 1_700_000_000_000)).toBe(60_000)
    expect(msUntilClaim(BigInt(1_700_000_000), 1_700_000_060_000)).toBe(0)
  })
})

describe("formatCooldown", () => {
  it.each([
    [0, "now"],
    [-5, "now"],
    [1, "1m"],
    [59 * 60_000, "59m"],
    [4 * 3_600_000 + 12 * 60_000, "4h 12m"],
    [7 * 86_400_000 - 60_000, "6d 23h"],
  ])("%i ms -> %s", (ms, text) => {
    expect(formatCooldown(ms)).toBe(text)
  })
})

describe("faucetState", () => {
  it("is not-deployed on a chain without a faucet", () => {
    expect(faucetState(1)).toEqual({ status: "not-deployed" })
  })
})
