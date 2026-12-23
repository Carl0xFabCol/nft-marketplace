"use client"

import type { Client } from "viem"
import { call, getBalance, getCode, multicall, readContract, simulateContract, waitForTransactionReceipt } from "viem/actions"
import { useClient } from "wagmi"
import type { ChainReader } from "@/lib/tx"

const readers = new WeakMap<Client, ChainReader>()

/** One reader for each client, so that hooks can depend on it. */
function readerOf(client: Client): ChainReader {
  let reader = readers.get(client)
  if (!reader) {
    // Each one takes and gives what the action it calls does, which ChainReader says.
    reader = {
      call: (args: never) => call(client, args),
      getBalance: (args: never) => getBalance(client, args),
      getCode: (args: never) => getCode(client, args),
      multicall: (args: never) => multicall(client, args),
      readContract: (args: never) => readContract(client, args),
      simulateContract: (args: never) => simulateContract(client, args),
      waitForTransactionReceipt: (args: never) => waitForTransactionReceipt(client, args),
    } as unknown as ChainReader
    readers.set(client, reader)
  }
  return reader
}

/**
 * Reads the chain. The same as usePublicClient of wagmi with only the actions the app uses: that one
 * brings all of them, and the cryptography of a few, which is 60 KB more for each page.
 */
export function useChainReader({ chainId }: { chainId: number }): ChainReader | undefined {
  const client = useClient({ chainId }) as Client | undefined
  return client && readerOf(client)
}
