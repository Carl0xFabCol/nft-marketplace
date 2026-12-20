// Replays the official Seaport deployment on a blank local Anvil chain and
// checks the canonical addresses come out. Skipped when anvil is not on PATH.
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createPublicClient, http } from "viem"
import { CANONICAL, deployCanonicalSeaport } from "./deploy-canonical"

const hasAnvil = spawnSync("anvil", ["--version"]).status === 0
const PORT = 8900 + Math.floor(Math.random() * 90)
const RPC = `http://127.0.0.1:${PORT}`
// Anvil's first default account.
const KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const

describe.skipIf(!hasAnvil)("deploy-canonical on a blank chain", () => {
  let anvil: ChildProcess | undefined

  beforeAll(async () => {
    anvil = spawn("anvil", ["--port", String(PORT), "--chain-id", "99801", "--silent"], { stdio: "ignore" })
    const client = createPublicClient({ transport: http(RPC) })
    for (let i = 0; i < 60; i++) {
      try {
        await client.getChainId()
        return
      } catch {
        await new Promise((r) => setTimeout(r, 250))
      }
    }
  })

  afterAll(() => {
    anvil?.kill()
  })

  it("only reports without confirmation", async () => {
    const lines: string[] = []
    const res = await deployCanonicalSeaport({ rpcUrl: RPC, privateKey: KEY, confirm: false, log: (m) => lines.push(m) })
    expect(res.deployed).toBe(false)
    expect(lines.filter((l) => l.startsWith("✗"))).toHaveLength(CANONICAL.steps.length)
  })

  it("deploys ConduitController and Seaport 1.6 at their canonical addresses, and re-running is a no-op", async () => {
    const res = await deployCanonicalSeaport({ rpcUrl: RPC, privateKey: KEY, confirm: true, log: () => {} })
    expect(res).toMatchObject({
      deployed: true,
      name: "Seaport",
      version: "1.6",
      conduitController: "0x00000000F9490004C11Cef243f5400493c00Ad63",
      seaport: "0x0000000000000068F116a894984e2DB1123eB395",
    })
    const lines: string[] = []
    await deployCanonicalSeaport({ rpcUrl: RPC, privateKey: KEY, confirm: true, log: (m) => lines.push(m) })
    expect(lines.filter((l) => l.startsWith("✓") && l.includes("already"))).toHaveLength(CANONICAL.steps.length)
  }, 60_000)
})
