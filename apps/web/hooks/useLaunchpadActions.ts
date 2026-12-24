"use client"

import { useReadContract, useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { LaunchPadABI } from "@/lib/abi"
import { useContractAddresses } from "@/hooks/useContractAddresses"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import type { ChainReader } from "@/lib/tx"

/**
 * Reads LaunchPad factory configuration for `chainId` (the data chain).
 * The factory is only deployed on some chains (Elysium), so all reads are
 * disabled when no address is configured for the active chain.
 */
export function useLaunchpadInfo(chainId: number) {
  const { LAUNCHPAD_CONTRACT_ADDRESS } = useContractAddresses(chainId)
  const enabled = !!LAUNCHPAD_CONTRACT_ADDRESS

  const { data: launchFee } = useReadContract({
    address: LAUNCHPAD_CONTRACT_ADDRESS,
    abi: LaunchPadABI,
    functionName: "launchFee",
    chainId,
    query: { enabled },
  })

  const { data: maxRoyaltyFee } = useReadContract({
    address: LAUNCHPAD_CONTRACT_ADDRESS,
    abi: LaunchPadABI,
    functionName: "MAX_ROYALTY_FEE",
    chainId,
    query: { enabled },
  })

  const { data: paused } = useReadContract({
    address: LAUNCHPAD_CONTRACT_ADDRESS,
    abi: LaunchPadABI,
    functionName: "paused",
    chainId,
    query: { enabled },
  })

  return { launchFee, maxRoyaltyFee, paused }
}

export interface CreateCollectionParams {
  name: string
  symbol: string
  /** Royalty in basis points (e.g. 500 = 5%). */
  royaltyFee: number
  royaltyReceiver: `0x${string}`
  /** 0 means unlimited. */
  maxSupply: bigint
  baseURI: string
  /** Price per token in wei. 0 means free. */
  mintPrice: bigint
  /** Minting window in seconds from launch. 0 means forever. */
  mintDuration: bigint
}

export interface UseCreateCollectionResult {
  createCollection: (params: CreateCollectionParams, value: bigint) => Promise<`0x${string}`>
  publicClient: ChainReader | undefined
}

/**
 * Deploys a new MiColeccion through the LaunchPad factory. The factory
 * auto-registers the collection in MarketplaceCore, so it becomes tradeable
 * without any admin action.
 */
export function useCreateCollection(chainId: number): UseCreateCollectionResult {
  const { writeContractAsync } = useWriteContract()
  const publicClient = useChainReader({ chainId })
  const guardWrite = useWriteGuard(chainId)

  const createCollection = async (params: CreateCollectionParams, value: bigint) => {
    const launchpad = guardWrite().LAUNCHPAD
    if (!launchpad) throw new Error("Launchpad is not available on this network")

    const hash = await writeContractAsync({
      address: launchpad,
      abi: LaunchPadABI,
      functionName: "createCollection",
      args: [
        params.name,
        params.symbol,
        params.royaltyFee,
        params.royaltyReceiver,
        params.maxSupply,
        params.baseURI,
        params.mintPrice,
        params.mintDuration,
      ],
      value,
      chainId,
    })

    return hash
  }

  return { createCollection, publicClient }
}
