"use client"

import { useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { MarketplaceABI } from "@/lib/abi"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import type { ChainReader } from "@/lib/tx"

export interface UseRegisterCollectionResult {
  registerCollection: (
    collection: `0x${string}`,
    royaltyFee: bigint,
    receiver: `0x${string}`,
  ) => Promise<`0x${string}`>
  publicClient: ChainReader | undefined
}

export function useRegisterCollection(chainId: number): UseRegisterCollectionResult {
  const { writeContractAsync } = useWriteContract()
  const publicClient = useChainReader({ chainId })
  const guardWrite = useWriteGuard(chainId)

  const registerCollection = async (collection: `0x${string}`, royaltyFee: bigint, receiver: `0x${string}`) => {
    const txHash = await writeContractAsync({
      address: guardWrite().MARKETPLACE,
      abi: MarketplaceABI,
      functionName: "registerCollection",
      args: [collection, Number(royaltyFee), receiver],
      chainId,
    })
    return txHash
  }

  return { registerCollection, publicClient }
}
