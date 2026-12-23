import { createPublicClient, fallback, http, type PublicClient } from "viem"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { BACKUP_RPC_URLS, SUPPORTED_CHAINS } from "@/lib/chains"
import { env } from "@/lib/env"

// Reads of the chain made by the server. A node that fails leaves its turn to the next one.
const chain = SUPPORTED_CHAINS.find(({ id }) => id === DATA_CHAIN_ID)!
const node = (url?: string) => http(url, { timeout: 10_000 })
/** The public ones, the fast one first. The last one, that of viem, takes few calls a minute but remembers every event. */
const shared = [node(BACKUP_RPC_URLS[DATA_CHAIN_ID]), node()]
const nodes = env.RPC_URL ? [node(env.RPC_URL), ...shared] : shared

/** Joins the reads made at once in a few calls. */
export const chainClient: PublicClient = createPublicClient({ chain, transport: fallback(nodes), batch: { multicall: { batchSize: 16_384 } } })

/** One call for each read, for those that are too much work to share one. */
export const singleClient: PublicClient = createPublicClient({ chain, transport: fallback(nodes) })

/** To search many blocks at once: a private node may refuse what the first public one does. */
export const historyClient: PublicClient = createPublicClient({ chain, transport: fallback(shared) })
