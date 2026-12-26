"use client"

import { FormEvent, useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { LayoutGrid, List, Search, X } from "lucide-react"
import type { Collection } from "@/types/user.types"
import { CollectionTiles } from "./CollectionTiles"
import CollectionsCol, { CollectionsColSkeleton } from "./CollectionsCol"

interface DirectoryProps {
  /** null while they load. */
  collections: Collection[] | null
  search: string
  offset: number
}

export function CollectionDirectory({ collections, search, offset }: DirectoryProps) {
  const [grid, setGrid] = useState(false)
  return (
    <>
      <header className="wall-banner directory-head" inert={!collections}>
        <div className="wall-art"><Image src="/art/day/collections.webp" alt="" width={1536} height={1024} preload sizes="(max-width: 720px) 100vw, 675px" /></div>
        <h1>Collections</h1>
        <CollectionsSearch key={search} initialQuery={search} />
        <div className="period layout-switch" role="group" aria-label="Collection layout">
          <button aria-pressed={!grid} aria-label="Table view" onClick={() => setGrid(false)}><List size={17} /></button>
          <button aria-pressed={grid} aria-label="Grid view" onClick={() => setGrid(true)}><LayoutGrid size={17} /></button>
        </div>
      </header>
      {!collections ? <CollectionsColSkeleton /> : grid && collections.length
        ? <CollectionTiles collections={collections} />
        : <CollectionsCol collections={collections} offset={offset} />}
    </>
  )
}

export function CollectionsSearch({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter()
  const [value, setValue] = useState(initialQuery)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = value.trim()
    router.push(query ? `/collections?q=${encodeURIComponent(query)}` : "/collections")
  }

  const clear = () => {
    setValue("")
    router.push("/collections")
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-2 w-full max-w-md">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-50" />
        <input
          type="text"
          aria-label="Search by name, symbol or address"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Name, symbol or address"
          className="w-full rounded-lg border border-(--accent)/30 bg-(--accent)/5 pl-9 pr-9 py-2 text-sm focus:outline-none focus:border-(--accent)"
        />
        {value && (
          <button type="button" onClick={clear} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 bg-transparent! text-(--text)! opacity-50 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <button type="submit" className="rounded-lg bg-(--accent) text-(--bg) font-semibold px-4 py-2 text-sm hover:opacity-90 transition">
        Search
      </button>
    </form>
  )
}
