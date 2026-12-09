import { afterEach, describe, expect, it } from "vitest"
import type { Address } from "viem"
import { CONTRACT_ADDRESSES, DEFAULT_ADDRESSES_CHAIN_ID } from "./addresses"
import { DEMO_COLLECTION_ADDRESSES, getDemoCollectionAddress } from "./demo"

const DEMO = "0x00000000000000000000000000000000000000De" as Address
const mutableDemo = DEMO_COLLECTION_ADDRESSES as Record<number, Address>

const original = { ...mutableDemo }
afterEach(() => {
  for (const key of Object.keys(mutableDemo)) delete mutableDemo[Number(key)]
  Object.assign(mutableDemo, original)
})

describe("getDemoCollectionAddress", () => {
  it("resolves the Sepolia demo created in C5", () => {
    expect(getDemoCollectionAddress(DEFAULT_ADDRESSES_CHAIN_ID)).toBe("0x90C940286c81626d0e10c54AE918D207940523b2")
  })

  it("is undefined for unknown or malformed chain ids", () => {
    expect(getDemoCollectionAddress(1)).toBeUndefined()
    expect(getDemoCollectionAddress(Number.NaN)).toBeUndefined()
  })

  it("returns the configured demo on a chain with a marketplace deployment", () => {
    const chainId = Number(Object.keys(CONTRACT_ADDRESSES)[0])
    mutableDemo[chainId] = DEMO
    expect(getDemoCollectionAddress(chainId)).toBe(DEMO)
  })

  it("refuses a demo on a chain without a marketplace deployment", () => {
    const undeployed = 1 // Ethereum mainnet: no marketplace contracts
    mutableDemo[undeployed] = DEMO
    expect(getDemoCollectionAddress(undeployed)).toBeUndefined()
  })
})
