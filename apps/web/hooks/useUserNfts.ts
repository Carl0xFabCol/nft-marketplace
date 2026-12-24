// hooks/useUserNfts.ts
import { useMemo } from "react"
import { Address } from "viem"
import { useReadContracts, useWriteContract } from "wagmi"
import { useChainReader } from "@/hooks/useChainReader"
import { useWallet } from "@/hooks/useWallet"
import { erc721Abi } from "viem"
import { EnrichedUserNFT, UserNFT } from "@/types/user.types"
import { useContractAddresses } from "@/hooks/useContractAddresses"
import { useWriteGuard } from "@/hooks/useWriteGuard"
import { useTx } from "@/app/context/TxContext"
import { assertWalletChain, chainGuardErrorMessage } from "@/lib/chainGuard"
import { UseBatchOperationsReturn } from "./useBatchOperations"
import { useCancelListBatch } from "./useListingActions"
import { waitForTxConfirmation } from "@/lib/tx"
import { contractErrorMessage, isUserRejection } from "@/lib/contractErrors"

interface UseUserNftsParams {
  nfts: EnrichedUserNFT[]
  batchOps: UseBatchOperationsReturn
  userAddress: Address
  chainId: number
  /** Called right after the delist tx is sent — optimistic local patch. */
  onDelist?: (items: UserNFT[]) => void
  /** Called when the delist tx fails — restore the optimistic patch. */
  onDelistFail?: (items: UserNFT[]) => void
}

export function useUserNfts({ nfts, batchOps, userAddress, chainId, onDelist, onDelistFail }: UseUserNftsParams) {
  const publicClient = useChainReader({ chainId })

  const { writeContractAsync } = useWriteContract()
  const { cancelListBatch } = useCancelListBatch(chainId)
  const { address, chainId: connectedChainId } = useWallet()
  const { CORE_CONTRACT_ADDRESS } = useContractAddresses(chainId)
  const guardWrite = useWriteGuard(chainId)
  const { delistBatch, approveBatch, clearBatch } = batchOps
  const { addTx, removeTx, updateTx } = useTx()

  // Collect the unique collection addresses
  const uniqueCollections = useMemo(() => {
    const addresses = new Set<string>()
    nfts.forEach((nft) => addresses.add(nft.collection_address.toLowerCase()))
    return Array.from(addresses)
  }, [nfts])

  // Check approvals for each collection
  const { data: approvals, refetch: refetchApprovals } = useReadContracts({
    contracts: uniqueCollections.map((collectionAddress) => ({
      address: collectionAddress as Address,
      abi: erc721Abi,
      functionName: "isApprovedForAll",
      args: [userAddress, CORE_CONTRACT_ADDRESS],
    })),
    chainId,
    query: {
      enabled: uniqueCollections.length > 0 && !!CORE_CONTRACT_ADDRESS && address?.toLowerCase() === userAddress.toLowerCase(),
    },
  })

  // Derived directly from the read results so it can never go stale.
  const approvalMap = useMemo(() => {
    const map = new Map<string, boolean>()
    approvals?.forEach((result, index) => {
      if (result.status === "success") {
        map.set(uniqueCollections[index], Boolean(result.result))
      }
    })
    return map
  }, [approvals, uniqueCollections])

  // Check that every collection in the approve batch is approved
  const allApproved = useMemo(() => {
    const collectionsToApprove = new Set(approveBatch.map((item) => item.toLowerCase()))
    for (const collection of collectionsToApprove) {
      if (!approvalMap.get(collection as string)) {
        return false
      }
    }
    return true
  }, [approveBatch, approvalMap])

  // Handler for delisting
  const handleDelist = async () => {
    const items = delistBatch
    if (!items.length) return

    try {
      assertWalletChain(connectedChainId, chainId)
    } catch (error) {
      alert(chainGuardErrorMessage(error))
      return
    }

    const collectionAddresses = items.map((i) => i.collection_address as Address)
    const tokenIds = items.map((i) => BigInt(i.token_id))

    try {
      const hash = await cancelListBatch(collectionAddresses, tokenIds)

      addTx({ hash, status: "loading", label: `Delisting ${items.length} items...` })

      // Optimistic local patch: the items stop rendering as listed immediately;
      // the indexer + realtime reconcile the DB `is_active = false`.
      onDelist?.(items)

      await waitForTxConfirmation(publicClient, hash)
      updateTx(hash, { status: "success", label: "Delisted!" })
      setTimeout(() => removeTx(hash), 5000)

      clearBatch("delist")
    } catch (err) {
      console.error("Delist error:", err)
      const hash = (err as { hash?: `0x${string}` })?.hash
      const message = contractErrorMessage(err, "Delist failed.")
      if (hash) {
        updateTx(hash, { status: "error", label: message })
        setTimeout(() => removeTx(hash), 5000)
      } else if (!isUserRejection(err)) {
        alert(message)
      }
      // Restore the optimistic patch so items don't stay visually unlisted.
      onDelistFail?.(items)
    }
  }

  // Handler for approving a collection
  const approveCollection = async (collectionAddress: Address) => {
    // Approve the marketplace to transfer all tokens of this collection.
    let txHash: `0x${string}` | undefined
    try {
      const { MARKETPLACE_CORE } = guardWrite()

      txHash = await writeContractAsync({
        address: collectionAddress,
        abi: erc721Abi,
        functionName: "setApprovalForAll",
        args: [MARKETPLACE_CORE, true],
        chainId,
      })

      addTx({ hash: txHash, label: "Approving collection", status: "loading" })

      await waitForTxConfirmation(publicClient, txHash)
      updateTx(txHash, { label: "Collection approved!", status: "success" })
      setTimeout(() => removeTx(txHash!), 5000)
      clearBatch("approve")
      void refetchApprovals()
    } catch (error) {
      const chainError = chainGuardErrorMessage(error)
      if (chainError) {
        alert(chainError)
        return
      }
      console.error("Approval error:", error)
      if (txHash) {
        updateTx(txHash, { label: contractErrorMessage(error, "Approval failed."), status: "error" })
        setTimeout(() => removeTx(txHash!), 6000)
      }
    }
  }

  return {
    approvalMap,
    allApproved,
    handleDelist,
    approveCollection,
  }
}
