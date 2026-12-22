"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { NFTProperties } from "./NftProperties"
import { NFTActions } from "./NftActions"
import NFTBids from "./NftBids"
import { useWallet } from "@/hooks/useWallet"
import { explorerAddressUrl } from "@/lib/chains"
import { NFTDetail as NFTDetailData } from "@/types/user.types"
import { IpfsImage } from "@/components/features/nft/IpfsImage"

const NFTHistory = dynamic(() => import("./NftHistory").then((m) => m.NFTHistory))

interface NFTDetailProps {
  nft: NFTDetailData
  chainId: number
}

export default function NFTDetail({ nft, chainId }: NFTDetailProps) {
  const [activeTab, setActiveTab] = useState<"details" | "history" | "properties" | "bids">("details")
  const { address } = useWallet()

  return (
    <div className="flex flex-col lg:flex-row gap-8 lg:gap-14 w-full">
      {/* NFT image */}
      <div className="token-art bg-(--bg-secondary) min-w-0 lg:w-1/2 h-min">
        <IpfsImage
          src={nft.image_url || nft.token_uri || undefined}
          alt={nft.name ?? "NFT"}
          className="w-full aspect-square object-cover"
          sizes="(max-width: 1023px) 92vw, 620px"
          priority
        />
      </div>

      {/* NFT details */}
      <div
        className={`
        min-w-0 lg:w-1/2
        flex flex-col gap-4
      `}
      >
        {/* Header */}
        <div className="flex flex-col gap-2">
          <h1 className="break-words">{nft.metadata?.name || nft.name || `NFT #${nft.token_id}`}</h1>
        </div>

        {/* Owner */}
        <div className="flex items-center gap-2">
          <span className="opacity-75">Owned by</span>
          <a href={`/user/${nft.owner_wallet}`} className="font-bold hover:text-(--accent)">
            {nft.ownerName || `${nft.owner_wallet.slice(0, 6)}...${nft.owner_wallet.slice(-4)}`}
          </a>
        </div>

        {/* Price / Actions */}
        <NFTActions nft={nft} chainId={chainId} />

        {/* Tabs */}
        <div className="tabs flex border-b border-(--text)/20">
          <button
            onClick={() => setActiveTab("details")}
            className={`px-4 py-2 border-b-2 bg-transparent! ${activeTab === "details" ? "border-(--accent) text-(--accent)!" : "border-transparent text-(--text)!"}`}
          >
            Details
          </button>
          <button
            onClick={() => setActiveTab("properties")}
            className={`px-4 py-2 border-b-2 bg-transparent! ${activeTab === "properties" ? "border-(--accent) text-(--accent)!" : "border-transparent text-(--text)!"}`}
          >
            Properties
          </button>
          <button
            onClick={() => setActiveTab("bids")}
            className={`px-4 py-2 border-b-2 bg-transparent! ${activeTab === "bids" ? "border-(--accent) text-(--accent)!" : "border-transparent text-(--text)!"}`}
          >
            Bids
          </button>
          <button
            onClick={() => setActiveTab("history")}
            className={`px-4 py-2 border-b-2 bg-transparent! ${activeTab === "history" ? "border-(--accent) text-(--accent)!" : "border-transparent text-(--text)!"}`}
          >
            History
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1">
          {activeTab === "details" && (
            <div className="flex flex-col gap-2">
              <p className="opacity-75">{nft.description}</p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <span className="opacity-75">Contract:</span>{" "}
                  <a href={explorerAddressUrl(nft.collection_address, chainId)} target="_blank" className="font-mono hover:text-(--accent)">
                    {nft.collection_address.slice(0, 6)}...{nft.collection_address.slice(-4)}
                  </a>
                </div>
                <div>
                  <span className="opacity-75">Token ID:</span>{" "}
                  <span className="font-bold">{nft.token_id}</span>
                </div>
              </div>
            </div>
          )}
          {activeTab === "properties" && <NFTProperties nft={nft} />}

          {activeTab === "bids" && <NFTBids bids={nft.bids ?? []} chainId={chainId} owner={address?.toLowerCase() == nft.owner_wallet} collectionAddress={nft.collection_address} tokenId={nft.token_id} />}
          {activeTab === "history" && <NFTHistory nft={nft} chainId={chainId} />}
        </div>
      </div>
    </div>
  )
}
