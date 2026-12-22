"use client"

import { useLayoutEffect } from "react"
import { LoadingMark } from "./Skeleton"

/** For loading.tsx: the page takes the place of its skeleton at once, without fading in again. */
export function PageLoadingMark({ label }: { label: string }) {
  useLayoutEffect(() => () => { document.documentElement.dataset.arriving = "filled" }, [])
  return <LoadingMark label={label} />
}
