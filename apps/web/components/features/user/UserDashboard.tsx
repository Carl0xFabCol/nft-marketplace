"use client"

import { useState } from "react"
import { flushSync } from "react-dom"
import dynamic from "next/dynamic"
import { Address } from "viem"
import { useWallet } from "@/hooks/useWallet"
import { useBatchOperations } from "@/hooks/useBatchOperations"
import { UserPageData, UserProfile } from "@/types/user.types"
import UserHeader from "./UserHeader"
import UserSidebar from "./UserSidebar"
import UserInventory from "./UserInventory"
import UserCollectionBids from "./UserCollectionBids"
import UserTokenBids from "./UserTokenBids"
import UserHistory from "./UserHistory"
import { Presence } from "@/components/ui/Presence"

const UserProfileEditor = dynamic(() => import("./UserProfileEditor").then((m) => m.UserProfileEditor), { ssr: false })

export type ViewType = "inventory" | "colBids" | "tokenBids" | "history"

const VIEW_ORDER: Record<ViewType, number> = {
  inventory: 1,
  colBids: 2,
  tokenBids: 3,
  history: 4,
}

/** Slides the old view out and the new one in, where the browser can (.user-view in market.css). */
function slide(forward: boolean, update: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return update()
  const { dataset } = document.documentElement
  dataset.slide = forward ? "forward" : "back"
  document.startViewTransition(() => flushSync(update)).finished.finally(() => delete dataset.slide)
}

interface UserDashboardProps {
  userAddress: Address
  chainId: number
  initialData: UserPageData
  profile: UserProfile | null
}

export default function UserDashboard({ userAddress, chainId, initialData, profile }: UserDashboardProps) {
  const [currentView, setCurrentView] = useState<ViewType>("inventory")
  const [selectedCollection, setSelectedCollection] = useState<Address | "">("")
  const [showSidebar, setShowSidebar] = useState(false)
  const [showProfileEditor, setShowProfileEditor] = useState(false)

  const { address } = useWallet()
  const isOwner = address?.toLowerCase() === userAddress.toLowerCase()

  const batchOps = useBatchOperations()

  const handleViewChange = (view: ViewType) => {
    if (view !== currentView) slide(VIEW_ORDER[view] > VIEW_ORDER[currentView], () => setCurrentView(view))
  }

  return (
    <div className="flex gap-2 w-full relative min-h-0 max-h-screen">
      <div className="flex min-w-0 lg:gap-4 relative grow">
        <Presence>
          {showSidebar && (
            <div className="user-sidebar overflow-hidden">
              <UserSidebar
                collections={initialData.collections}
                nfts={initialData.nfts}
                listings={initialData.listings}
                selectedCollection={selectedCollection}
                onSelectCollection={(address: Address | "") => setSelectedCollection(address)}
              />
            </div>
          )}
        </Presence>

        <div className="flex flex-2 flex-col min-w-0 overflow-auto">
          <div className="shrink-0 z-15">
            <UserHeader
              userAddress={userAddress}
              selectedCollection={selectedCollection}
              collections={initialData.collections}
              currentView={currentView}
              onViewChange={handleViewChange}
              onToggleSidebar={() => setShowSidebar((v) => !v)}
              showSidebar={showSidebar}
              profile={profile}
              isOwner={isOwner}
              onEditProfile={() => setShowProfileEditor(true)}
            />
          </div>

          <div>
            <div className="relative min-h-0 grow">
              <div className="user-view flex flex-col min-h-0 grow">
                {currentView === "inventory" && (
                  <UserInventory
                    userAddress={userAddress}
                    chainId={chainId}
                    initialNfts={initialData.nfts}
                    collectionAddress={selectedCollection}
                    listings={initialData.listings}
                    hasMoreNfts={initialData.hasMore}
                    collections={initialData.collections}
                    batchOps={batchOps}
                  />
                )}
                {currentView === "colBids" && (
                  <UserCollectionBids collections={initialData.collections} collectionBids={initialData.collectionBids} batchOps={batchOps} userAddress={userAddress} chainId={chainId} />
                )}
                {currentView === "tokenBids" && (
                  <UserTokenBids
                    collections={initialData.collections}
                    tokenBids={initialData.tokenBids}
                    selectedCollection={selectedCollection}
                    batchOps={batchOps}
                    userAddress={userAddress}
                    chainId={chainId}
                  />
                )}
                {currentView === "history" && <UserHistory activity={initialData.activity} userAddress={userAddress} chainId={chainId} totalPages={initialData.activityTotalPages ?? 1} />}
              </div>
            </div>
          </div>
        </div>
      </div>

      <Presence>
        {showProfileEditor && (
          <UserProfileEditor userAddress={userAddress} chainId={chainId} profile={profile} onClose={() => setShowProfileEditor(false)} />
        )}
      </Presence>
    </div>
  )
}
