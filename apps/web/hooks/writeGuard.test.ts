// Write hooks + chainGuard, with wagmi mocked: a write must be refused (and
// writeContractAsync never reached) unless the wallet is on the data chain and
// that chain has marketplace contracts.
//
// Sepolia is the only web chain. Its real (generated, C4) addresses are used by
// default; `deployed.sepolia` swaps in fixture addresses, or `null` simulates a
// chain with no deployment so the fail-closed paths stay covered.
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ContractAddresses } from "@marketplace/contracts"

const wallet = vi.hoisted(() => ({ chainId: undefined as number | undefined }))
const deployed = vi.hoisted(() => ({ sepolia: undefined as ContractAddresses | null | undefined }))
const writeContractAsync = vi.hoisted(() => vi.fn(async () => "0xhash" as const))

vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useCallback: <T,>(f: T) => f }))
vi.mock("wagmi", () => ({
  useConfig: () => ({}),
  useWriteContract: () => ({ writeContractAsync }),
  usePublicClient: () => undefined,
}))
vi.mock("wagmi/actions", () => ({ getConnection: () => ({ chainId: wallet.chainId }) }))
vi.mock("@marketplace/contracts", async (orig) => {
  const actual = await orig<typeof import("@marketplace/contracts")>()
  return {
    ...actual,
    getContractAddresses: (chainId: number) => {
      if (chainId !== 11155111 || deployed.sepolia === undefined) return actual.getContractAddresses(chainId)
      return deployed.sepolia ?? undefined // null = simulate "not deployed"
    },
  }
})

import { useBuy } from "./useBuyActions"
import { useAcceptTokenBid, useBidCollection, useCancelTokenBid } from "./useBidActions"
import { useCancelList } from "./useListingActions"
import { ChainGuardError, DATA_CHAIN_ID, assertWriteTarget, requireChainContracts } from "@/lib/chainGuard"
import { networkStatus } from "@/lib/networkStatus"
import type { AcceptQuote } from "@/lib/bidAcceptance"

const B = BigInt
const ELYSIUM = 99801
const SEPOLIA = 11155111
const COLLECTION = "0x00000000000000000000000000000000000000c1" as const
const BIDDER = "0x00000000000000000000000000000000000000b1" as const
const SEPOLIA_FIXTURE: ContractAddresses = {
  MARKETPLACE: "0x00000000000000000000000000000000000000a1",
  MARKETPLACE_BIDS: "0x00000000000000000000000000000000000000a2",
  MARKETPLACE_CORE: "0x00000000000000000000000000000000000000a3",
  LAUNCHPAD: "0x00000000000000000000000000000000000000a4",
}

const quote: AcceptQuote = {
  kind: "token",
  collection: COLLECTION,
  bidder: BIDDER,
  tokenIds: [B(7)],
  price: B(1000),
  total: B(1000),
  marketplaceFeeBps: B(250),
  marketplaceFee: B(25),
  royalty: B(50),
  royaltySources: ["collection"],
  proceeds: B(925),
}

const writes = () => [
  () => useBuy(SEPOLIA).buy(COLLECTION, B(1), B(1000)),
  () => useCancelList(SEPOLIA).cancelList(COLLECTION, 1),
  () => useCancelTokenBid(SEPOLIA).cancelTokenBid(COLLECTION, 1),
  () => useBidCollection(SEPOLIA).bidCollection(COLLECTION, B(1000), 2, 0),
  () => useAcceptTokenBid(SEPOLIA).acceptTokenBid(quote),
]

beforeEach(() => {
  writeContractAsync.mockClear()
  wallet.chainId = undefined
  deployed.sepolia = undefined
})

describe("data chain", () => {
  // FINAL_PLAN C4: Sepolia resolves to its generated, verified deployment.
  it("is Sepolia and resolves its verified deployment (C4)", async () => {
    const actual = await vi.importActual<typeof import("@marketplace/contracts")>("@marketplace/contracts")
    const sepolia = actual.getContractAddresses(SEPOLIA)
    expect(DATA_CHAIN_ID).toBe(SEPOLIA)
    expect(sepolia?.LAUNCHPAD).toBeDefined()
    expect(requireChainContracts(DATA_CHAIN_ID)).toBe(sepolia)
  })

  // FINAL_PLAN B1: without a deployment it must fail closed, never borrow addresses.
  it("fails closed when the data chain has no deployment", () => {
    deployed.sepolia = null
    expect(() => requireChainContracts(DATA_CHAIN_ID)).toThrow(/not deployed on Sepolia/)
  })
})

describe("write gate (assertWriteTarget)", () => {
  it("rejects disconnected, wrong-chain and non-deployed targets", () => {
    deployed.sepolia = SEPOLIA_FIXTURE
    expect(() => assertWriteTarget(undefined, SEPOLIA)).toThrow(ChainGuardError)
    expect(() => assertWriteTarget(ELYSIUM, SEPOLIA)).toThrow(/Wrong network/)
    expect(() => assertWriteTarget(1, 1)).toThrow(ChainGuardError) // unsupported page chain
    expect(() => assertWriteTarget(ELYSIUM, ELYSIUM)).toThrow("unsupported chain") // not a web chain since B1
    expect(() => requireChainContracts(1)).toThrow(/not deployed/)
  })

  it("rejects a matching wallet while the chain has no deployment", () => {
    deployed.sepolia = null
    expect(() => assertWriteTarget(SEPOLIA, SEPOLIA)).toThrow(/not deployed on Sepolia/)
  })

  it("returns the target chain's contracts when the wallet matches", () => {
    deployed.sepolia = SEPOLIA_FIXTURE
    expect(assertWriteTarget(SEPOLIA, SEPOLIA)).toBe(SEPOLIA_FIXTURE)
  })
})

describe("write hooks never reach the wallet on a chain mismatch", () => {
  for (const [label, chainId] of [
    ["disconnected", undefined],
    ["Elysium wallet", ELYSIUM],
    ["unsupported chain", 1],
  ] as const) {
    it(`${label}: every write is refused with a ChainGuardError`, async () => {
      deployed.sepolia = SEPOLIA_FIXTURE
      wallet.chainId = chainId
      for (const write of writes()) {
        await expect(write()).rejects.toBeInstanceOf(ChainGuardError)
      }
      expect(writeContractAsync).not.toHaveBeenCalled()
    })
  }

  it("wallet on the data chain without a deployment: every write is refused (fail closed)", async () => {
    deployed.sepolia = null
    wallet.chainId = SEPOLIA
    for (const write of writes()) {
      await expect(write()).rejects.toBeInstanceOf(ChainGuardError)
    }
    expect(writeContractAsync).not.toHaveBeenCalled()
  })

  it("wallet on the data chain: writes go to that chain's router with chainId pinned", async () => {
    deployed.sepolia = SEPOLIA_FIXTURE
    wallet.chainId = SEPOLIA
    for (const write of writes()) await write()
    expect(writeContractAsync).toHaveBeenCalledTimes(writes().length)
    for (const [call] of writeContractAsync.mock.calls as unknown as [{ address: string; chainId: number }][]) {
      expect(call.address).toBe(SEPOLIA_FIXTURE.MARKETPLACE)
      expect(call.chainId).toBe(SEPOLIA)
    }
  })

  it("acceptTokenBid passes exactly the quoted bounds (0 slippage)", async () => {
    deployed.sepolia = SEPOLIA_FIXTURE
    wallet.chainId = SEPOLIA
    await useAcceptTokenBid(SEPOLIA).acceptTokenBid(quote)
    const [call] = writeContractAsync.mock.calls[0] as unknown as [{ functionName: string; args: unknown[] }]
    expect(call.functionName).toBe("acceptTokenBid")
    expect(call.args).toEqual([COLLECTION, B(7), BIDDER, B(1000), B(925)])
  })
})

describe("networkStatus (switch-network banner)", () => {
  const hasContracts = (id: number) => id === ELYSIUM || id === SEPOLIA
  it("is ok when disconnected or on the data chain", () => {
    expect(networkStatus({ isConnected: false, walletChainId: 1, dataChainId: SEPOLIA, hasContracts })).toEqual({ kind: "ok" })
    expect(networkStatus({ isConnected: true, walletChainId: SEPOLIA, dataChainId: SEPOLIA, hasContracts })).toEqual({ kind: "ok" })
  })
  it("flags unsupported chains and other supported chains", () => {
    expect(networkStatus({ isConnected: true, walletChainId: 1, dataChainId: SEPOLIA, hasContracts })).toEqual({ kind: "unsupported", walletChainId: 1 })
    expect(networkStatus({ isConnected: true, walletChainId: ELYSIUM, dataChainId: SEPOLIA, hasContracts })).toEqual({ kind: "wrong-chain", walletChainId: ELYSIUM })
  })
})
