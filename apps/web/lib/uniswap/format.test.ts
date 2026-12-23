import { describe, expect, it } from "vitest"
import { formatAmount, formatBrief, formatNumber, formatPercent, parseAmount, toField } from "./format"

const ETHER = 10n ** 18n

describe("formatAmount", () => {
  it.each([
    [0n, 18, "0"],
    [1n, 18, "<0.000000001"],
    [ETHER, 18, "1"],
    [1234567890000000000000n, 18, "1,234.56"],
    [999_999_999n * ETHER + ETHER / 2n, 18, "999,999,999"],
    [123456789012345n, 18, "0.000123456"],
    [47461230000n, 6, "47,461.2"],
    // 1.9999999 is not shown as 2.
    [1999999900000000000n, 18, "1.99999"],
  ])("%s with %i decimals is %s", (amount, decimals, text) => {
    expect(formatAmount(amount, decimals)).toBe(text)
  })
})

describe("toField", () => {
  it("writes amounts that can be read back", () => {
    for (const amount of [0n, 1n, 123_456_789n, 1234567890123456789012n]) {
      expect(parseAmount(toField(amount, 18), 18)).toBe(amount)
      expect(parseAmount(toField(amount, 18, 6), 18)).toBeLessThanOrEqual(amount)
    }
    expect(toField(1234567890123456789012n, 18, 6)).toBe("1234.56")
  })
})

describe("formatNumber", () => {
  it("keeps five digits of any size", () => {
    expect(formatNumber(47461.23)).toBe("47,461")
    expect(formatNumber(0.00002108995)).toBe("0.00002109")
    expect(formatNumber(1234567)).toBe("1.235M")
  })

  it("names the ends of a full range", () => {
    expect(formatNumber(1.0001 ** 887220)).toBe("∞")
    expect(formatNumber(1.0001 ** -887220)).toBe("0")
  })

  it("writes percentages", () => {
    expect(formatPercent(0.003)).toBe("0.3%")
    expect(formatPercent(0.00001)).toBe("<0.01%")
    expect(formatPercent(1 - (1 - 0.0001))).toBe("0.01%")
    expect(formatPercent(0)).toBe("0%")
    expect(formatPercent(0.12345)).toBe("12.35%")
  })
})

describe("parseAmount", () => {
  it.each([
    ["1.5", 18, 1500000000000000000n],
    ["0,5", 6, 500000n],
    [".5", 6, 500000n],
    ["2.", 6, 2000000n],
    // More decimals than the token has: the rest is dropped.
    ["1.23456789", 6, 1234567n],
  ])("reads %s", (text, decimals, amount) => {
    expect(parseAmount(text, decimals)).toBe(amount)
  })

  it.each(["", ".", "abc", "-1", "1e5", "1.2.3", "1,000.5"])("does not read %o", (text) => {
    expect(parseAmount(text, 18)).toBeUndefined()
  })
})

it("shortens small prices where there is little room", () => {
  expect(formatBrief(0.000023431)).toBe("0.00002343")
  expect(formatBrief(47461.2)).toBe("47,461")
  expect(formatBrief(0)).toBe("0")
})
