"use client"

import { useQueryClient } from "@tanstack/react-query"
import type { Hash, TransactionReceipt } from "viem"
import { useChainReader } from "@/hooks/useChainReader"
import { useTx } from "@/app/context/TxContext"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { waitForTxConfirmation } from "@/lib/tx"

export interface TransactionLabels {
  pending: string
  done: string
  failed: string
}

/**
 * Sends one transaction on the data chain and follows it in the corner of the screen until it is
 * mined. Then everything on the page is read again. It rejects if the wallet refuses or the
 * transaction fails, for the caller to explain.
 */
export function useTransaction() {
  const publicClient = useChainReader({ chainId: DATA_CHAIN_ID })
  const guardWrite = useWriteGuard(DATA_CHAIN_ID)
  const { addTx, updateTx, removeTx } = useTx()
  const queries = useQueryClient()

  return async (send: () => Promise<Hash>, labels: TransactionLabels): Promise<TransactionReceipt> => {
    guardWrite()
    const hash = await send()
    addTx({ hash, status: "loading", label: labels.pending })
    try {
      const receipt = await waitForTxConfirmation(publicClient, hash)
      updateTx(hash, { status: "success", label: labels.done })
      setTimeout(() => removeTx(hash), 5000)
      return receipt
    } catch (error) {
      updateTx(hash, { status: "error", label: labels.failed })
      setTimeout(() => removeTx(hash), 6000)
      throw error
    } finally {
      void queries.invalidateQueries()
    }
  }
}
