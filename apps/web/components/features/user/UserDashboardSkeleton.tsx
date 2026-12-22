"use client"

import { useParams } from "next/navigation"
import { IoIosArrowDown } from "react-icons/io"
import type { Address } from "viem"
import { useWallet } from "@/hooks/useWallet"
import { NftCardSkeletons } from "@/components/features/nft/NftCard"
import UserHeader from "./UserHeader"

const nothing = () => {}

/** Mirrors UserDashboard on its inventory tab. */
export function UserDashboardSkeleton() {
  const { userAddress } = useParams<{ userAddress: Address }>()
  const { address } = useWallet()
  const isOwner = !!address && address.toLowerCase() === userAddress?.toLowerCase()
  return (
    <div className="flex flex-col w-full max-h-screen overflow-hidden" inert>
      <UserHeader loading userAddress={userAddress} selectedCollection="" collections={[]} currentView="inventory" onViewChange={nothing}
        onToggleSidebar={nothing} showSidebar={false} profile={null} isOwner={isOwner} onEditProfile={nothing} />
      <div className="flex gap-4 items-center flex-wrap mb-4">
        {isOwner && (
          <div className="py-2 flex gap-2 flex-wrap">
            {["List", "Delist"].map((label) => (
              <button key={label} disabled className="rounded flex gap-3 py-1 px-6 border border-(--accent) opacity-30"><span>{label}</span><span>0</span></button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-4 ml-auto">
          <button className="py-1 bg-transparent! flex items-center gap-2 text-(--text)!"><span className="text-sm">Price</span><IoIosArrowDown className="rotate-180" /></button>
          <button className="py-1 bg-transparent! flex items-center gap-2 text-(--text)!"><span className="text-sm">Id</span><IoIosArrowDown className="opacity-50" /></button>
          <input type="text" placeholder="Search token ID" className="px-3 py-1 rounded border border-(--text)/20 bg-transparent text-sm" />
        </div>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4 pr-2"><NftCardSkeletons count={12} /></div>
    </div>
  )
}
