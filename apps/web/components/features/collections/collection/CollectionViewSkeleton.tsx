import { FaGavel, FaSearch } from "react-icons/fa"
import { HiOutlineCollection } from "react-icons/hi"
import { IoIosArrowDown } from "react-icons/io"
import { NftCardSkeletons } from "@/components/features/nft/NftCard"
import { ColInfoSkeleton } from "./ColInfo"

/** Mirrors ColInfo and the items tab of CollectionClientArea. */
export function CollectionViewSkeleton() {
  return (
    <>
      <ColInfoSkeleton />
      <div className="flex flex-col" inert>
        <div className="flex items-center border-b border-(--text)/20">
          <button className="bg-transparent! flex items-center gap-2 px-4 py-3 border-b-2 text-(--accent)! border-(--accent)"><HiOutlineCollection /><span>Items</span></button>
          <button className="bg-transparent! flex items-center gap-2 px-4 py-3 border-b-2 border-transparent text-(--text)/50!"><FaGavel /><span>Bids</span></button>
        </div>
        <div className="tools-row flex flex-wrap w-full justify-between items-center py-4 gap-4">
          <div className="flex gap-4 items-center">
            <button disabled className="flex items-center py-1 gap-3 px-6 rounded border opacity-30"><span>Buy</span><span>0</span></button>
            <button disabled className="flex items-center py-1 gap-3 px-6 rounded border opacity-30"><FaGavel /><span>Bid</span><span>0</span></button>
            <label className="flex items-center gap-2"><input type="checkbox" className="w-4 h-4" /><span className="text-sm">Only listed</span></label>
            <div className="flex items-center gap-4">
              <button className="py-1 bg-transparent! flex items-center gap-2 text-(--text)!"><span className="text-sm">Price</span><IoIosArrowDown className="rotate-180" /></button>
              <button className="py-1 bg-transparent! flex items-center gap-2 text-(--text)!"><span className="text-sm">Id</span><IoIosArrowDown className="opacity-50" /></button>
            </div>
            <label className="flex gap-2 items-center px-3 py-1"><FaSearch className="opacity-65" /><input type="text" placeholder="Search NFTs" className="p-1 bg-transparent! w-full" /></label>
          </div>
          <button className="rounded px-5 py-1 flex items-center bg-(--accent) text-(--bg-secondary) gap-2"><FaGavel /><span>Place collection bid</span></button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,165px),1fr))] gap-4 pb-4"><NftCardSkeletons count={24} /></div>
      </div>
    </>
  )
}
