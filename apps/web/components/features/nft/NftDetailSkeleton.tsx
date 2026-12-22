"use client"

import { FaTag } from "react-icons/fa"
import { useWallet } from "@/hooks/useWallet"
import { Bone } from "@/components/ui/Skeleton"

/** Mirrors NFTDetail for a token that is not listed, as most are. */
export function NFTDetailSkeleton() {
  const { address } = useWallet()
  return (
    <div className="flex flex-col lg:flex-row gap-8 lg:gap-14 w-full" inert>
      <div className="token-art min-w-0 lg:w-1/2 h-min"><div className="bone-box w-full aspect-square" /></div>
      <div className="min-w-0 lg:w-1/2 flex flex-col gap-4">
        <h1><Bone>Collection #000</Bone></h1>
        <div className="flex items-center gap-2"><span className="opacity-75">Owned by</span><Bone>0x0000...0000</Bone></div>
        {address ? (
          <div className="card rounded-xl p-6 border border-(--text)/20 flex flex-col gap-3 items-center">
            <FaTag className="text-3xl opacity-50" />
            <Bone>This NFT is not listed for sale</Bone>
            <div className="bone-box w-full h-[42px] rounded-xl" />
          </div>
        ) : (
          <div className="border-y border-(--line) py-4 flex"><Bone>Connect your wallet to interact with this NFT</Bone></div>
        )}
        <div className="tabs flex border-b border-(--text)/20">
          {["Details", "Properties", "Bids", "History"].map((tab, i) => (
            <button key={tab} className={`px-4 py-2 border-b-2 bg-transparent! ${i ? "border-transparent text-(--text)!" : "border-(--accent) text-(--accent)!"}`}>{tab}</button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <p />
          <div className="grid grid-cols-2 gap-2 text-sm"><div className="flex"><Bone>Contract: 0x0000...0000</Bone></div><div className="flex"><Bone>Token ID: 000</Bone></div></div>
        </div>
      </div>
    </div>
  )
}
