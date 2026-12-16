import { Address } from "viem"
import { getContractAddresses, getStandaloneLaunchpad } from "@marketplace/contracts"
import { LaunchPadAbi } from "@marketplace/contracts/abis/generated/launchpad"
import { SEAPORT_CHAINS } from "@marketplace/shared"
import { seaportAbi } from "@marketplace/seaport"
// Decode with the ABIs generated from the compiled contracts, not the
// hand-pasted ones: the hand-pasted Core ABI lacks CollectionUnverified,
// RoyaltyOverrideCleared and others, and BatchEventFetcher silently skips logs
// it cannot decode (Phase 3A, IDX-5). The web still uses the hand-pasted ABIs
// until Phase 4.
import { MarketplaceBidsEventsAbi, MarketplaceCoreEventsAbi } from "@marketplace/contracts/abis/generated/events"
import type { ContractConfig } from "../types/indexer.types"
import { env } from "./env"

// ═══════════════════════════════════════════════════════════════════════════════
// CONTRACT CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

// Resolve addresses for whichever chain this indexer process is configured for
// (via the required CHAIN_ID env var). This lets the same code index
// either Sepolia or Elysium depending on how the process is launched.
// Sepolia has the legacy Core/Bids contracts; Elysium mainnet only has
// Seaport. A chain with neither is a configuration error.
const addresses = getContractAddresses(env.chainId)
const seaport = SEAPORT_CHAINS[env.chainId]
if (!addresses && !seaport) {
  throw new Error(`Chain ${env.chainId} has neither marketplace contracts nor Seaport configured`)
}

/**
 * Centralized configuration for all contracts to index.
 * To add a new contract, simply add it to this array.
 */
const LEGACY_CONTRACTS = (a: NonNullable<typeof addresses>): ContractConfig[] => [
  {
    name: "core",
    address: a.MARKETPLACE_CORE as Address,
    abi: MarketplaceCoreEventsAbi,
    // Deliberately NOT indexed (guarded by handlers/EventCoverage.test.ts):
    // - CollectionRegistrationExecuted: emitted next to CollectionRegistered on
    //   the router path (MarketplaceCore.sol _registerCollectionFromRouter);
    //   handling both would double-insert the collection (IDX-12).
    // - RoyaltySourceUsed: emitted on every royalty computation of a sale;
    //   per-sale telemetry with no table to land in.
    events: [
      // Collection events
      "CollectionRegistered",
      "CollectionVerified",
      "CollectionUnverified",
      "CollectionRoyaltyUpdated",
      "RoyaltyOverrideCleared",
      "LaunchpadAuthorized",
      // Listing events
      "ListingCreated",
      "ListingUpdated",
      "ListingCancelled",
      // Sale events
      "Sale",
      // Proceeds
      "Withdrawal",
      // Admin events
      "MarketplaceFeeUpdated",
      "FeeReceiverUpdated",
      "OwnershipTransferred",
      "Paused",
      "Unpaused",
    ],
  },
  {
    name: "bids",
    address: a.MARKETPLACE_BIDS as Address,
    abi: MarketplaceBidsEventsAbi,
    events: [
      // Collection bid events
      "CollectionBidPlaced",
      "CollectionBidAccepted",
      "CollectionBidCancelled",
      // Token bid events
      "TokenBidPlaced",
      "TokenBidAccepted",
      "TokenBidCancelled",
      // Proceeds
      "Withdrawal",
      // Admin events
      "Paused",
      "Unpaused",
    ],
  },
]

/**
 * Seaport is shared with other marketplaces: these events are fetched for the
 * whole contract and the handlers act only on orders in seaport_orders.
 */
const SEAPORT_CONTRACT = (address: Address): ContractConfig => ({
  name: "seaport",
  address,
  abi: seaportAbi,
  events: ["OrderFulfilled", "OrderCancelled", "CounterIncremented"],
})

/**
 * A standalone LaunchPad (Seaport chains) announces new collections with
 * CollectionDeployed; on legacy chains Core's CollectionRegistered does it.
 */
const standaloneLaunchpad = getStandaloneLaunchpad(env.chainId)
const LAUNCHPAD_CONTRACT = (address: Address): ContractConfig => ({
  name: "launchpad",
  address,
  abi: LaunchPadAbi,
  events: ["CollectionDeployed"],
})

export const CONTRACTS_TO_INDEX: ContractConfig[] = [
  ...(addresses ? LEGACY_CONTRACTS(addresses) : []),
  ...(seaport ? [SEAPORT_CONTRACT(seaport.seaport)] : []),
  ...(standaloneLaunchpad ? [LAUNCHPAD_CONTRACT(standaloneLaunchpad.address)] : []),
]

/** True when this process indexes a standalone LaunchPad. */
export const LAUNCHPAD_ENABLED = Boolean(standaloneLaunchpad)

/** True when this process indexes Seaport orders (the chain has Seaport). */
export const SEAPORT_ENABLED = Boolean(seaport)
