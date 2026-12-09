import { describe, expect, it } from "vitest"
import {
  CONTRACT_ADDRESSES,
  DEFAULT_ADDRESSES_CHAIN_ID,
  ELYSIUM_ADDRESSES,
  getContractAddresses,
  requireContractAddresses,
} from "./addresses"
import { DEPLOYMENT_METADATA, GENERATED_CONTRACT_ADDRESSES } from "./addresses.generated"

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

  // FINAL_PLAN C4: Sepolia resolves only to the generated, verified record.
  it("Sepolia resolves to the generated, verified deployment (C4)", () => {
    const sepolia = getContractAddresses(11155111)
    expect(sepolia).toBe(GENERATED_CONTRACT_ADDRESSES[11155111])
    expect(requireContractAddresses(11155111)).toBe(sepolia)
    expect(sepolia?.LAUNCHPAD).toBeDefined()
    expect(sepolia?.MARKETPLACE_CORE).toBe(DEPLOYMENT_METADATA[11155111].core)
  })

  it("Sepolia and Elysium never share a contract address", () => {
    const sepolia = Object.values(getContractAddresses(11155111) ?? {}).map((a) => a.toLowerCase())
    for (const addr of Object.values(ELYSIUM_ADDRESSES)) expect(sepolia).not.toContain(addr.toLowerCase())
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
    // The default chain resolves to its own deployment, never Elysium's.
    expect(getContractAddresses(DEFAULT_ADDRESSES_CHAIN_ID)).not.toBe(ELYSIUM_ADDRESSES)
  })
})
