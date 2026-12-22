import { createPublicClient, fallback, http, type PublicClient } from "viem"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { BACKUP_RPC_URLS, SUPPORTED_CHAINS } from "@/lib/chains"
import { env } from "@/lib/env"

// Reads of the chain made by the server. A node that fails leaves its turn to the next one.
export const chain = SUPPORTED_CHAINS.find(({ id }) => id === DATA_CHAIN_ID)!
export const nodes = [env.RPC_URL, BACKUP_RPC_URLS[DATA_CHAIN_ID]].map((url) => http(url, { timeout: 10_000 }))

/** Joins the reads made at once in a few calls. */
export const chainClient: PublicClient = createPublicClient({ chain, transport: fallback(nodes), batch: { multicall: { batchSize: 16_384 } } })
