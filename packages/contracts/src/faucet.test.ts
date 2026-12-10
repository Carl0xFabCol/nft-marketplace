import { describe, expect, it } from "vitest"
import { FAUCET_ADDRESSES, getFaucetAddress } from "./faucet"

describe("getFaucetAddress", () => {
  it("returns undefined on a chain without a faucet", () => {
    expect(getFaucetAddress(1)).toBeUndefined()
  })

  it("resolves the live Sepolia faucet", () => {
    expect(getFaucetAddress(11155111)).toBe("0x6c619a2124d5e36Fc878c37649617d75E00B4019")
  })

  it("does not resolve inherited object keys", () => {
    expect(getFaucetAddress("constructor" as unknown as number)).toBeUndefined()
  })

  it("only holds checksummed-looking 20-byte addresses", () => {
    for (const address of Object.values(FAUCET_ADDRESSES)) expect(address).toMatch(/^0x[0-9a-fA-F]{40}$/)
  })
})
