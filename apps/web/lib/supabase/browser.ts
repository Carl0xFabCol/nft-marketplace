// lib/supabase/browser.ts
//
// The browser client of Supabase, downloaded when something needs it. It is the largest library of
// the app after React (70 KB), and a visitor who has not signed in may never need it.

type BrowserSupabase = typeof import("./client").supabase

let loading: Promise<BrowserSupabase> | undefined
const waiting = new Set<(supabase: BrowserSupabase) => void>()

export function loadSupabase(): Promise<BrowserSupabase> {
  if (!loading) {
    loading = import("./client").then(({ supabase }) => {
      waiting.forEach((listener) => listener(supabase))
      return supabase
    })
    // Without connection, for example: the next one that needs it tries again.
    loading.catch(() => { loading = undefined })
  }
  return loading
}

/** Calls `listener` as soon as somebody loads the client, before they can use it. Returns how to stop waiting. */
export function whenSupabaseLoads(listener: (supabase: BrowserSupabase) => void): () => void {
  let waits = true
  const once = (supabase: BrowserSupabase) => {
    waiting.delete(once)
    if (waits) listener(supabase)
  }
  if (loading) loading.then(once, () => { if (waits) waiting.add(once) })
  else waiting.add(once)
  return () => {
    waits = false
    waiting.delete(once)
  }
}

/** Whether the cookies have a login that Supabase would restore. */
export const hasSavedLogin = () => /(?:^|;\s*)sb-[^=]+-auth-token/.test(document.cookie)
