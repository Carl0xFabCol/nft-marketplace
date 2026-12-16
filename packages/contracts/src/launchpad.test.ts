import { describe, expect, it } from "vitest"
import { getContractAddresses, getLaunchpadAddress, getStandaloneLaunchpad, STANDALONE_LAUNCHPADS } from "./index"

describe("getLaunchpadAddress", () => {
  it("falls back to the legacy address map", () => {
    expect(getLaunchpadAddress(99801)).toBe(getContractAddresses(99801)?.LAUNCHPAD)
  })

  it("returns a standalone LaunchPad when one is recorded, and nothing for unknown chains", () => {
    expect(getLaunchpadAddress(1)).toBeUndefined()
    STANDALONE_LAUNCHPADS[424242] = { address: "0x00000000000000000000000000000000000000aa", deployBlock: 5n }
    try {
      expect(getLaunchpadAddress(424242)).toBe("0x00000000000000000000000000000000000000aa")
      expect(getStandaloneLaunchpad(424242)?.deployBlock).toBe(5n)
    } finally {
      delete STANDALONE_LAUNCHPADS[424242]
    }
  })
})
