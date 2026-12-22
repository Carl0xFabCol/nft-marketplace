import "dotenv/config"
import { supabase } from "./supabase"
import { logger } from "./utils/logger"
import { env } from "./config/env"
import { CONTRACTS_TO_INDEX, LAUNCHPAD_ENABLED, SEAPORT_ENABLED } from "./config/contracts.config"
import { getContractAddresses } from "@marketplace/contracts"

// Providers
import { ProviderPool } from "./providers/ProviderPool"
import { ViemRpcProvider } from "./providers/ViemRpcProvider"
import type { IRpcProvider } from "./providers/IRpcProvider"

// Fetchers
import { BatchEventFetcher } from "./fetchers/BatchEventFetcher"
import { MetadataFetcher } from "./fetchers/MetadataFetcher"

// Repositories
import { ActivityRepository } from "./persistence/ActivityRepository"
import { CollectionsRepository } from "./persistence/CollectionsRepository"
import { ListingsRepository } from "./persistence/ListingsRepository"
import { BidsRepository } from "./persistence/BidsRepository"
import { NFTRepository } from "./persistence/NFTRepository"
import { IndexerStateRepository } from "./persistence/IndexerStateRepository"
import { ContractIndexerStateRepository } from "./persistence/ContractIndexerStateRepository"
import { SeaportRepository } from "./persistence/SeaportRepository"

// Handlers
import { HandlerRegistry } from "./handlers/HandlerRegistry"
import { createCoreEventHandlers } from "./handlers/CoreEventHandler"
import { createBidsEventHandlers } from "./handlers/BidsEventHandler"
import { createTransferHandler } from "./handlers/TransferHandler"
import { createSeaportEventHandlers } from "./handlers/SeaportEventHandler"
import { createLaunchpadEventHandlers } from "./handlers/LaunchpadEventHandler"

// Orchestrator
import { IndexerOrchestrator } from "./services/IndexerOrchestrator"

// ═══════════════════════════════════════════════════════════════════════════════
// MARKETPLACE INDEXER - ENTRY POINT
// ═══════════════════════════════════════════════════════════════════════════════

async function main() {
  logger.info("🚀 Starting Marketplace Indexer...")

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. INITIALIZE PROVIDER POOL
  // ─────────────────────────────────────────────────────────────────────────────

  // Helper to get the appropriate token for a given URL
  const getTokenForUrl = (url: string): string | undefined => {
    // If this is the fast URL, use fastRpcToken
    if (url === env.fastRpcUrl) {
      return env.fastRpcToken
    }
    // If this is the archive URL and different from fast, use archiveRpcToken, else fast token
    if (url === env.archiveRpcUrl) {
      return (url !== env.fastRpcUrl && env.archiveRpcToken) ? env.archiveRpcToken : env.fastRpcToken
    }
    // If this is the fallback URL and different from fast, use fallbackRpcToken, else fast token
    if (url === env.fallbackRpcUrl) {
      return (url !== env.fastRpcUrl && env.fallbackRpcToken) ? env.fallbackRpcToken : env.fastRpcToken
    }
    return env.fastRpcToken
  }

  // Conduit API key - use for all providers if set (takes precedence over individual tokens)
  const conduitToken = env.conduitApiKey

  // Helper to build provider config with optional headers
  const buildProviderConfig = (
    name: string,
    url: string,
    type: "fast" | "archive",
    chainId: number,
  ): { name: string; url: string; type: "fast" | "archive"; chainId: number; headers?: Record<string, string> } => {
    const token = conduitToken || getTokenForUrl(url)
    const config = {
      name,
      url,
      type,
      chainId,
    } as { name: string; url: string; type: "fast" | "archive"; chainId: number; headers?: Record<string, string> }

    if (token) {
      config.headers = { "X-API-Key": token }
    }

    return config
  }

  // Check for duplicate URLs and log redundancy warnings
  const providerUrls = [env.fastRpcUrl, env.archiveRpcUrl, env.fallbackRpcUrl].filter(Boolean) as string[]
  const uniqueUrls = [...new Set(providerUrls)]
  if (uniqueUrls.length < providerUrls.length) {
    logger.warn(
      {
        totalProviders: providerUrls.length,
        uniqueUrls: uniqueUrls.length,
        duplicates: providerUrls.length - uniqueUrls.length,
      },
      "⚠️  Provider URL redundancy issue: Some providers share the same URL. No backup redundancy exists if this endpoint fails.",
    )
  }

  const providers: IRpcProvider[] = [
    new ViemRpcProvider(buildProviderConfig("fast", env.fastRpcUrl, "fast", env.chainId)),
  ]

  // Add archive provider if configured
  if (env.archiveRpcUrl) {
    providers.push(new ViemRpcProvider(buildProviderConfig("archive", env.archiveRpcUrl, "archive", env.chainId)))
  }

  // Add fallback provider if configured
  if (env.fallbackRpcUrl) {
    providers.push(new ViemRpcProvider(buildProviderConfig("fallback", env.fallbackRpcUrl, "fast", env.chainId)))
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 1a. VERIFY PROVIDERS BELONG TO THE TARGET CHAIN
  // ─────────────────────────────────────────────────────────────────────────────
  // A misconfigured URL (e.g. a Sepolia endpoint in an Elysium deployment) would
  // otherwise be trusted for head-block detection, causing the indexer to request
  // eth_getLogs for blocks far beyond the real chain head ("invalid block range
  // params" / "nonce too high"-style RPC failures). Reject mismatched providers.
  const verifiedProviders: IRpcProvider[] = []
  for (const provider of providers) {
    try {
      const providerChainId = await provider.getChainId()
      if (providerChainId !== env.chainId) {
        logger.error(
          { provider: provider.name, expectedChainId: env.chainId, actualChainId: providerChainId },
          "❌ Provider chain mismatch — excluding provider from pool",
        )
        continue
      }
      verifiedProviders.push(provider)
    } catch (error) {
      logger.warn(
        { provider: provider.name, error: error instanceof Error ? error.message : String(error) },
        "⚠️  Could not verify provider chain — excluding provider from pool",
      )
    }
  }

  if (verifiedProviders.length === 0) {
    throw new Error(
      `No RPC providers match CHAIN_ID=${env.chainId}. Check FAST_RPC_URL / ARCHIVE_RPC_URL / FALLBACK_RPC_URL.`,
    )
  }

  const providerPool = new ProviderPool(verifiedProviders)

  // Health check
  await providerPool.checkHealth()

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. INITIALIZE FETCHERS
  // ─────────────────────────────────────────────────────────────────────────────

  // Get the first provider for fetchers (pool will handle fallback)
  const primaryProvider = await providerPool.executeWithFallback(async (p) => p)
  if (!primaryProvider) {
    throw new Error("Failed to get a working provider")
  }

  const eventFetcher = new BatchEventFetcher(primaryProvider, env.batchSize, env.maxParallelRequests)
  const metadataFetcher = new MetadataFetcher(primaryProvider)

  logger.info("✅ Fetchers initialized")

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. INITIALIZE REPOSITORIES
  // ─────────────────────────────────────────────────────────────────────────────

  const activityRepo = new ActivityRepository(supabase)
  const collectionsRepo = new CollectionsRepository(supabase)
  const listingsRepo = new ListingsRepository(supabase)
  const bidsRepo = new BidsRepository(supabase)
  const nftRepo = new NFTRepository(supabase)
  const stateRepo = new IndexerStateRepository(supabase)
  const contractStateRepo = new ContractIndexerStateRepository(supabase)
  const seaportRepo = SEAPORT_ENABLED ? new SeaportRepository(supabase) : undefined

  logger.info("✅ Repositories initialized")

  // ─────────────────────────────────────────────────────────────────────────────
  // 3a. SEED CONTRACT INDEXER STATE FOR EXISTING COLLECTIONS
  // ─────────────────────────────────────────────────────────────────────────────
  // Initialize per-contract block tracking for all registered collections.
  // If a collection has no state entry, seed it with its indexer_block as the starting point.
  // This is idempotent — running it multiple times has no side effects.
  const existingCollections = await collectionsRepo.getAll(env.chainId)
  const seededBlocks = await contractStateRepo.getLastBlocks(existingCollections.map((c) => c.contract_address), env.chainId)
  for (const collection of existingCollections) {
    const contractAddress = collection.contract_address
    const indexerBlock = Number(collection.indexer_block ?? 0)

    if (!seededBlocks.has(contractAddress.toLowerCase())) {
      // Store indexerBlock - 1 so the next run starts *at* indexerBlock (inclusive).
      // Using indexerBlock here would skip the registration block itself.
      const seedBlock = Math.max(indexerBlock - 1, 0)
      await contractStateRepo.upsertContractState(contractAddress, env.chainId, seedBlock)
      logger.info({ contractAddress, lastBlock: seedBlock }, "🌱 Seeded contract indexer state for collection")
    }
  }

  logger.info({ collectionsSeeded: existingCollections.length }, "✅ Contract indexer state seeded")

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. INITIALIZE HANDLER REGISTRY
  // ─────────────────────────────────────────────────────────────────────────────

  const handlerRegistry = new HandlerRegistry()

  // Legacy Core/Bids handlers only where those contracts exist (Sepolia).
  const legacyHandlers = getContractAddresses(env.chainId)
    ? [
        ...createCoreEventHandlers(activityRepo, collectionsRepo, listingsRepo, nftRepo, metadataFetcher),
        ...createBidsEventHandlers(activityRepo, bidsRepo, collectionsRepo, listingsRepo, nftRepo, metadataFetcher),
      ]
    : []
  const seaportHandlers = [
    ...(seaportRepo ? createSeaportEventHandlers(seaportRepo) : []),
    ...(LAUNCHPAD_ENABLED ? createLaunchpadEventHandlers(activityRepo, collectionsRepo, metadataFetcher) : []),
  ]

  // NFT Transfer handler (for dynamically-registered collection contracts)
  const transferHandler = createTransferHandler(activityRepo, nftRepo, metadataFetcher, seaportRepo)
  handlerRegistry.registerAll([...legacyHandlers, ...seaportHandlers, transferHandler])

  logger.info(
    {
      legacyHandlers: legacyHandlers.length,
      seaportHandlers: seaportHandlers.length,
      totalHandlers: legacyHandlers.length + seaportHandlers.length + 1,
    },
    "✅ Event handlers registered",
  )

  // Seaport orders past their end time stop counting at once (the floor and
  // reads filter on end_time); this only tidies their status.
  if (seaportRepo) {
    const expire = () =>
      seaportRepo
        .expireOrders()
        .then((n) => n > 0 && logger.info({ expired: n }, "⌛ Seaport orders expired"))
        .catch((error) => logger.warn({ error: error instanceof Error ? error.message : String(error) }, "⚠️  Seaport expiry failed"))
    void expire()
    setInterval(expire, 5 * 60_000).unref()
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. INITIALIZE ORCHESTRATOR
  // ─────────────────────────────────────────────────────────────────────────────

  const orchestrator = new IndexerOrchestrator(providerPool, eventFetcher, handlerRegistry, stateRepo, contractStateRepo, collectionsRepo, CONTRACTS_TO_INDEX, {
    pollingIntervalMs: env.pollingIntervalMs,
    batchSize: env.batchSize,
    chainId: env.chainId,
    confirmations: env.confirmations,
  })

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. SETUP GRACEFUL SHUTDOWN
  // ─────────────────────────────────────────────────────────────────────────────

  const shutdown = (signal: string) => {
    logger.info({ signal }, "🛑 Shutdown signal received")
    orchestrator.stop()

    // Give it time to finish current iteration
    setTimeout(() => {
      if (orchestrator.isRunning()) {
        logger.warn("⚠️  Forcing shutdown after timeout")
        process.exit(0)
      }
    }, 30000) // 30 second grace period
  }

  process.on("SIGINT", () => shutdown("SIGINT"))
  process.on("SIGTERM", () => shutdown("SIGTERM"))

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. START INDEXER
  // ─────────────────────────────────────────────────────────────────────────────

  logger.info(
    {
      contracts: CONTRACTS_TO_INDEX.map((c) => c.name),
      chainId: env.chainId,
      pollingIntervalMs: env.pollingIntervalMs,
      batchSize: env.batchSize,
    },
    "🎯 Configuration loaded",
  )

  await orchestrator.start()

  logger.info("👋 Indexer stopped gracefully")
}

// ═══════════════════════════════════════════════════════════════════════════════
// START APPLICATION
// ═══════════════════════════════════════════════════════════════════════════════

main().catch((error) => {
  logger.error(
    {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    },
    "❌ Fatal error in main()",
  )
  process.exit(1)
})
