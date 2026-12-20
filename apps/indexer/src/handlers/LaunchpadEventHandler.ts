import type { Address } from "viem"
import type { IEventHandler } from "./IEventHandler"
import type { ParsedEvent } from "../types/indexer.types"
import type { MetadataFetcher } from "../fetchers/MetadataFetcher"
import type { ActivityRepository } from "../persistence/ActivityRepository"
import type { CollectionsRepository } from "../persistence/CollectionsRepository"
import { env } from "../config/env"
import { logger } from "../utils/logger"

// ═══════════════════════════════════════════════════════════════════════════════
// STANDALONE LAUNCHPAD (Seaport chains)
// ═══════════════════════════════════════════════════════════════════════════════
// On Seaport chains there is no MarketplaceCore to emit CollectionRegistered,
// so a LaunchPad collection enters `collections` from CollectionDeployed. The
// orchestrator then follows its Transfer events from the deployment block,
// which is what lets Seaport listings track their token's owner.

interface CollectionDeployedArgs {
  collection: Address
  creator: Address
  name: string
  symbol: string
}

export class CollectionDeployedHandler implements IEventHandler<CollectionDeployedArgs> {
  readonly contractName = "launchpad"
  readonly eventName = "CollectionDeployed"

  constructor(
    private activityRepo: ActivityRepository,
    private collectionsRepo: CollectionsRepository,
    private metadataFetcher: MetadataFetcher,
  ) {}

  async handle(event: ParsedEvent<CollectionDeployedArgs>): Promise<void> {
    const { collection, creator, name, symbol } = event.args
    const block = Number(event.blockNumber)
    const at = new Date(event.blockTimestamp * 1000)
    const royaltyFee = await this.metadataFetcher.getRoyaltyBps(collection)

    logger.info({ collection, creator, blockNumber: block }, "🚀 Handling LaunchPad CollectionDeployed")

    await this.collectionsRepo.upsert({
      contractAddress: String(collection).toLowerCase(),
      chainId: env.chainId,
      creatorWallet: String(creator).toLowerCase(),
      name,
      symbol,
      royaltyFee,
      // Verification is a curation decision, never automatic.
      isVerified: false,
      deployedAt: block,
      indexerBlock: block,
      createdAt: at,
      updatedAt: at,
    })

    await this.activityRepo.insert({
      event: "COLLECTION_REGISTERED",
      collectionAddress: String(collection),
      from: String(creator),
      txHash: String(event.transactionHash),
      createdAt: at,
      logIndex: event.logIndex,
      sourceContract: this.contractName,
    })
  }
}

export function createLaunchpadEventHandlers(
  activityRepo: ActivityRepository,
  collectionsRepo: CollectionsRepository,
  metadataFetcher: MetadataFetcher,
): IEventHandler<any>[] {
  return [new CollectionDeployedHandler(activityRepo, collectionsRepo, metadataFetcher)]
}
