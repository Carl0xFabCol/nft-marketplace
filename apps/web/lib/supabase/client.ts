// Large: the browser gets it through lib/supabase/browser.ts, when something needs it.
import { createBrowserClient } from "@supabase/ssr"

export const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
