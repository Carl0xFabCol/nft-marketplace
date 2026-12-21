import pino from "pino"
import { createPublicClient, http } from "viem"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { loggerHooks } from "./logger"
import { redactSecrets } from "./redact"

const KEY = "s3cr3t-api-key"
const URL = `http://127.0.0.1:1/v3/${KEY}`

beforeEach(() => {
  for (const name of ["ARCHIVE_RPC_URL", "FALLBACK_RPC_URL", "FAST_RPC_TOKEN", "ARCHIVE_RPC_TOKEN", "FALLBACK_RPC_TOKEN", "CONDUIT_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ETHERSCAN_API_KEY"]) {
    vi.stubEnv(name, "")
  }
  vi.stubEnv("FAST_RPC_URL", URL)
})
afterEach(() => vi.unstubAllEnvs())

describe("redactSecrets", () => {
  it("keeps only the host of an RPC URL", () => {
    expect(redactSecrets(`URL: ${URL} failed`)).toBe("URL: http://127.0.0.1:1/*** failed")
  })

  it("hides query-string keys and basic-auth credentials", () => {
    vi.stubEnv("FAST_RPC_URL", `https://user:pass@rpc.example?key=${KEY}`)
    expect(redactSecrets(`https://user:pass@rpc.example?key=${KEY}`)).toBe("https://***@rpc.example/***")
  })

  it("does not expose the tail of a URL that extends another one", () => {
    vi.stubEnv("ARCHIVE_RPC_URL", `${URL}-archive`)
    expect(redactSecrets(`${URL}-archive`)).toBe("http://127.0.0.1:1/***")
  })

  it("hides header tokens and leaves keyless URLs alone", () => {
    vi.stubEnv("FAST_RPC_URL", "https://rpc.example")
    vi.stubEnv("CONDUIT_API_KEY", KEY)
    expect(redactSecrets(`https://rpc.example ${KEY}`)).toBe("https://rpc.example ***")
  })
})

describe("logger", () => {
  it("never writes the key from a real viem error", async () => {
    const error: Error = await createPublicClient({ transport: http(URL, { retryCount: 0 }) }).getChainId().then(
      () => Promise.reject(new Error("expected the request to fail")),
      (e) => e,
    )
    expect(error.message).toContain(KEY) // viem does include it

    const lines: string[] = []
    const log = pino({ hooks: loggerHooks }, { write: (line: string) => void lines.push(line) })
    log.error({ error: error.message, err: error, fastRpcUrl: URL }, "failed")
    expect(lines).toHaveLength(1)
    expect(lines[0]).not.toContain(KEY)
    expect(JSON.parse(lines[0]).fastRpcUrl).toBe("http://127.0.0.1:1/***")
  })
})
