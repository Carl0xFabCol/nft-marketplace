import { getAddress } from "viem"
import { describe, expect, it } from "vitest"
import { getMarketContracts, MARKET_CONTRACTS } from "./market"

describe("getMarketContracts", () => {
  it("returns undefined on a chain without MARKET", () => {
    expect(getMarketContracts(1)).toBeUndefined()
    expect(getMarketContracts("constructor" as unknown as number)).toBeUndefined()
  })

  it("resolves MARKET on Sepolia", () => {
    expect(getMarketContracts(11155111)?.token).toBe("0x3EbA7Ae98B6223a8a4568c4Db9c11AF72368f1f8")
  })

  it("only holds checksummed addresses", () => {
    for (const contracts of Object.values(MARKET_CONTRACTS)) {
      for (const address of Object.values(contracts)) expect(getAddress(address)).toBe(address)
    }
  })
})
