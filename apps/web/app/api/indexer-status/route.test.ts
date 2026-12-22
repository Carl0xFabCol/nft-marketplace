import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"

let servers: Server[] = []

async function node(answer: RequestListener) {
  const server = createServer(answer)
  servers.push(server)
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const busy: RequestListener = (_, res) => res.writeHead(429, { "retry-after": "60" }).end()
const atBlock16: RequestListener = (_, res) => res.writeHead(200, { "content-type": "application/json" }).end('{"jsonrpc":"2.0","id":1,"result":"0x10"}')

/** GET with the cursor at block 13 and these two nodes. */
async function status(first: RequestListener, second: RequestListener) {
  const [url, backup] = [await node(first), await node(second)]
  const query = { select: () => query, eq: () => query, abortSignal: () => query, maybeSingle: async () => ({ data: { last_block: 13 }, error: null }) }
  vi.doMock("@/lib/env", () => ({ env: { RPC_URL: url } }))
  vi.doMock("@/lib/chains", async (original) => ({ ...(await original<typeof import("@/lib/chains")>()), BACKUP_RPC_URLS: { [DATA_CHAIN_ID]: backup } }))
  vi.doMock("@/lib/supabase/admin", () => ({ createSupabaseAdmin: () => ({ from: () => query }) }))
  const { GET } = await import("./route")
  return GET()
}

beforeEach(() => {
  vi.resetModules()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  servers.forEach((server) => server.close())
  servers = []
})

it("asks the second node at once when the first one says to wait", async () => {
  const response = await status(busy, atBlock16)
  expect(await response.json()).toMatchObject({ indexedBlock: "13", headBlock: "16" })
  expect(response.headers.get("cache-control")).toContain("s-maxage")
})

it("answers without a head, and keeps it out of the CDN, when both nodes refuse", async () => {
  const response = await status(busy, busy)
  expect(await response.json()).toMatchObject({ indexedBlock: "13", headBlock: null })
  expect(response.headers.get("cache-control")).toBe("no-store")
})
