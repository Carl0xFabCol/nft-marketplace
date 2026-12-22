import type { ReactNode } from "react"

/** The demo lists two collections. More placeholders than that would leave a gap when they load. */
export const COLLECTION_PLACEHOLDERS = [0, 1]

/** A placeholder as big as the sample text inside it, in the font of its parent. */
export function Bone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span aria-hidden className={`bone ${className}`}>{children}</span>
}

/** Announces a loading area. RouteTransition's bar waits while one is on the page. */
export function LoadingMark({ label }: { label: string }) {
  return <span data-loading role="status" className="sr-only">{label}</span>
}
