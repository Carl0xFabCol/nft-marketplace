import { describe, expect, it } from "vitest"
import { streamAt } from "./stakingStream"

const ether = 10n ** 18n
const day = 86_400n
const stored = { totalStaked: 100n * ether, rewardPerToken: ether, undistributed: 7n * ether, streamLeft: 7n * day, lastUpdate: 1_000n }

describe("streamAt", () => {
  it("shares out in proportion to the time", () => {
    expect(streamAt(stored, 1_000n)).toEqual({ rewardPerToken: ether, undistributed: 7n * ether })
    // One ETH a day among 100 tokens.
    expect(streamAt(stored, 1_000n + 2n * day)).toEqual({ rewardPerToken: ether + ether / 50n, undistributed: 5n * ether })
  })

  it("ends with everything shared out", () => {
    const end = { rewardPerToken: ether + (7n * ether) / 100n, undistributed: 0n }
    expect(streamAt(stored, 1_000n + 7n * day)).toEqual(end)
    expect(streamAt(stored, 1_000n + 70n * day)).toEqual(end)
    expect(streamAt({ ...stored, undistributed: 0n, streamLeft: 0n }, 1_000n)).toEqual({ rewardPerToken: ether, undistributed: 0n })
  })

  it("stops while nobody stakes, and with a clock that is behind", () => {
    const same = { rewardPerToken: ether, undistributed: 7n * ether }
    expect(streamAt({ ...stored, totalStaked: 0n }, 1_000n + 70n * day)).toEqual(same)
    expect(streamAt(stored, 0n)).toEqual(same)
  })
})
