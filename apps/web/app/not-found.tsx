import { LazyAppShell } from "@/components/LazyAppShell"
import { NotFoundNotice } from "@/components/NotFoundNotice"

export const metadata = { title: "Page not found" }

/** For addresses that match no route, which only get the root layout. */
export default function NotFound() {
  return <LazyAppShell><NotFoundNotice /></LazyAppShell>
}
