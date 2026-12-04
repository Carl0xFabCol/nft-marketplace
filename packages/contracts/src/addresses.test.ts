import { describe, expect, it } from "vitest"
import {
  CONTRACT_ADDRESSES,
  DEFAULT_ADDRESSES_CHAIN_ID,
  ELYSIUM_ADDRESSES,
  getContractAddresses,
  requireContractAddresses,
} from "./addresses"

describe("contracts addresses", () => {
  it("ELYSIUM_ADDRESSES matches deployed Elysium contracts", () => {
    expect(typeof ELYSIUM_ADDRESSES.MARKETPLACE).toBe("string")
    expect(typeof ELYSIUM_ADDRESSES.MARKETPLACE_CORE).toBe("string")
    expect(typeof ELYSIUM_ADDRESSES.MARKETPLACE_BIDS).toBe("string")
  })

  it("CONTRACT_ADDRESSES is keyed by chain id", () => {
    expect(CONTRACT_ADDRESSES[99801]).toBe(ELYSIUM_ADDRESSES)
  })

  it("DEFAULT_ADDRESSES_CHAIN_ID defaults to Sepolia", () => {
    expect(DEFAULT_ADDRESSES_CHAIN_ID).toBe(11155111)
  })

  // FINAL_PLAN B1: no verified Sepolia deployment exists until C4, so Sepolia
  // must fail closed instead of resolving to unverified, pre-audit addresses.
  it("Sepolia resolves to undefined until the verified deployment lands (C4)", () => {
    expect(getContractAddresses(11155111)).toBeUndefined()
    expect(() => requireContractAddresses(11155111)).toThrow(/chainId 11155111/)
  })

  it("getContractAddresses resolves Elysium by chain id", () => {
    const addrs = getContractAddresses(99801)
    expect(addrs).toBe(ELYSIUM_ADDRESSES)
  })

  it("getContractAddresses returns undefined for unknown chains (no fallback, ADDR-2)", () => {
    for (const chainId of [1, 999999, 0, -1, 1.5, Number.NaN]) {
      expect(getContractAddresses(chainId)).toBeUndefined()
    }
    // Inherited object keys are not chains.
    expect(getContractAddresses("constructor" as unknown as number)).toBeUndefined()
  })

  it("requireContractAddresses throws for unknown chains and resolves known ones", () => {
    expect(() => requireContractAddresses(1)).toThrow(/chainId 1/)
    expect(requireContractAddresses(99801)).toBe(ELYSIUM_ADDRESSES)
    // The default chain has no deployment until C4: it must not borrow Elysium's.
    expect(getContractAddresses(DEFAULT_ADDRESSES_CHAIN_ID)).toBeUndefined()
  })
})
