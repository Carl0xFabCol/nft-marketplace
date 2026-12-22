import type { SupabaseClient } from "@supabase/supabase-js"
import { logger } from "../utils/logger"

// ═══════════════════════════════════════════════════════════════════════════════
// CONTRACT INDEXER STATE REPOSITORY
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Per-contract indexing progress tracking.
 * Each row tracks the last_block processed for a specific contract address.
 * Table: contract_indexer_state (PK: (chain_id, contract_address) since 20261028091500)
 */
export interface ContractIndexerState {
  contract_address: string
  chain_id: number
  last_block: number
  created_at?: string
  updated_at?: string
}

/**
 * Repository for per-contract indexer state.
 * Tracks the last processed block for each dynamically-registered collection contract.
 * This is separate from the global indexer_state which tracks overall progress for
 * static contracts (core, bids).
 */
export class ContractIndexerStateRepository {
  constructor(private supabase: SupabaseClient) {}

  /**
   * Get the last indexed block for a specific contract address.
   * Returns null if no state exists yet (contract is new, start from deploy block).
   */
  async getContractState(contractAddress: string, chainId: number): Promise<ContractIndexerState | null> {
    const { data, error } = await this.supabase
      .from("contract_indexer_state")
      .select("*")
      .eq("contract_address", contractAddress.toLowerCase())
      .eq("chain_id", chainId)
      .single()

    if (error && error.code !== "PGRST116") {
      // PGRST116 = no rows returned, which is fine for new contracts
      logger.error({ error, contractAddress, chainId }, "❌ Failed to fetch contract indexer state")
      throw error
    }

    return data
  }

  /**
   * Upsert the last indexed block for a contract.
   * Uses INSERT ... ON CONFLICT (contract_address, chain_id) DO UPDATE.
   */
  async upsertContractState(
    contractAddress: string,
    chainId: number,
    lastBlock: number,
  ): Promise<void> {
    const { error } = await this.supabase.from("contract_indexer_state").upsert(
      {
        contract_address: contractAddress.toLowerCase(),
        chain_id: chainId,
        last_block: lastBlock,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "contract_address,chain_id" },
    )

    if (error) {
      logger.error({ error, contractAddress, chainId, lastBlock }, "❌ Failed to upsert contract indexer state")
      throw error
    }
  }

  /** Upsert the same last indexed block for several contracts in one request. */
  async upsertContractStates(contractAddresses: string[], chainId: number, lastBlock: number): Promise<void> {
    if (contractAddresses.length === 0) return
    const updatedAt = new Date().toISOString()
    const { error } = await this.supabase.from("contract_indexer_state").upsert(
      contractAddresses.map((address) => ({ contract_address: address.toLowerCase(), chain_id: chainId, last_block: lastBlock, updated_at: updatedAt })),
      { onConflict: "contract_address,chain_id" },
    )

    if (error) {
      logger.error({ error, contracts: contractAddresses.length, chainId, lastBlock }, "❌ Failed to upsert contract indexer states")
      throw error
    }
  }

  /**
   * Last indexed block of each contract that has one, by lower-case address. A
   * chain can have more rows than the API returns at once, so contracts missing
   * from the list are read singly instead of being taken for new ones.
   */
  async getLastBlocks(contractAddresses: string[], chainId: number): Promise<Map<string, number>> {
    const blocks = new Map((await this.getAllForChain(chainId)).map((state) => [state.contract_address.toLowerCase(), state.last_block]))
    for (const address of contractAddresses) {
      const key = address.toLowerCase()
      if (blocks.has(key)) continue
      const state = await this.getContractState(key, chainId)
      if (state) blocks.set(key, state.last_block)
    }
    return blocks
  }

  /**
   * Insert a cursor row only if (contract_address, chain_id) has none.
   * Returns true when a row was created; an existing row is never changed.
   */
  async seedIfMissing(contractAddress: string, chainId: number, lastBlock: number): Promise<boolean> {
    const { data, error } = await this.supabase
      .from("contract_indexer_state")
      .upsert(
        { contract_address: contractAddress.toLowerCase(), chain_id: chainId, last_block: lastBlock, updated_at: new Date().toISOString() },
        { onConflict: "contract_address,chain_id", ignoreDuplicates: true },
      )
      .select("contract_address")

    if (error) {
      logger.error({ error, contractAddress, chainId, lastBlock }, "❌ Failed to seed contract indexer state")
      throw error
    }
    return Array.isArray(data) && data.length > 0
  }

  /**
   * Get all contract states for a given chain.
   * Used during startup to discover all contracts being indexed.
   */
  async getAllForChain(chainId: number): Promise<ContractIndexerState[]> {
    const { data, error } = await this.supabase.from("contract_indexer_state").select("contract_address, chain_id, last_block").eq("chain_id", chainId)

    if (error) {
      logger.error({ error, chainId }, "❌ Failed to fetch all contract indexer states")
      throw error
    }

    return data || []
  }
}
