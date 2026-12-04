// @marketplace/database: Supabase client factories.
//
// Usage (browser, apps/web):
//   import { createAnonClient } from "@marketplace/database/client"
//
// Usage (server / indexer, apps/indexer):
//   import { createServiceClient } from "@marketplace/database/client"
//
// The indexer owns its own repositories (apps/indexer/src); this package only
// provides the clients. Supabase generated types live in
// apps/web/lib/supabase/types.ts.

export { createAnonClient, createServiceClient } from "./client";
