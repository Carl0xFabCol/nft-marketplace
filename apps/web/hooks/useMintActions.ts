"use client"

import { useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { MiColeccionABI } from "@/lib/abi"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import type { ChainReader } from "@/lib/tx"

export interface UseMintResult {
  mint: (amount: number, address: `0x${string}`, to: `0x${string}`, value: bigint) => Promise<`0x${string}`>
  publicClient: ChainReader | undefined
}

export function useMint(chainId: number): UseMintResult {
  const { writeContractAsync } = useWriteContract()
  const publicClient = useChainReader({ chainId })
  const guardWrite = useWriteGuard(chainId)

  const mint = async (amount: number, address: `0x${string}`, to: `0x${string}`, value: bigint) => {
    guardWrite()
    const hash = await writeContractAsync({
      address,
      abi: MiColeccionABI,
      functionName: "batchMint",
      args: [to, BigInt(amount)],
      value,
      chainId,
    })

    return hash
  }

  return { mint, publicClient }
}
