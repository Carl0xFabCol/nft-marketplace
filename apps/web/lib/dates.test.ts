import { describe, expect, it } from "vitest"
import { formatDuration } from "./dates"

describe("formatDuration", () => {
  const MIN = 60_000
  const HOUR = 60 * MIN

  it.each([
    [0, "0m"],
    [-5 * MIN, "0m"],
    [30_000, "<1m"],
    [12 * MIN, "12m"],
    [HOUR, "1h"],
    [23 * HOUR + 41 * MIN, "23h 41m"],
    [24 * HOUR, "1d"],
    [52 * HOUR + 59 * MIN, "2d 4h"],
  ])("formats %d ms as %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected)
  })
})
