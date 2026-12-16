// End-to-end check of the builders against the real Seaport 1.6 on an Anvil
// fork of Elysium mainnet. Needs `anvil` on PATH, ELYSIUM_RPC_URL, and the
// Foundry artifacts (run `forge build` in packages/contracts/foundry first).
//
//   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz pnpm --filter @marketplace/seaport test:fork

import { spawn, type ChildProcess } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestClient, defineChain, erc20Abi, getAddress, http, parseEther, parseEventLogs, type TransactionReceipt, publicActions, walletActions, type Address, type Hex } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { CHAIN_IDS, getSeaportChainConfig, SEAPORT_1_6_ADDRESS } from "@marketplace/shared"
import {
  buildCollectionOffer,
  buildListing,
  buildTokenOffer,
  describeFulfillment,
  fulfillCollectionOfferCall,
  fulfillOrderCall,
  orderHash,
  orderTypedData,
  randomSalt,
  submitOrder,
  type OrderRow,
  seaportAbi,
  validateOrder,
  type OrderComponents,
} from "./index"

const RPC = process.env.ELYSIUM_RPC_URL
const ARTIFACT = path.resolve(__dirname, "../../contracts/foundry/out/MockNFT.t.sol/MockNFT.json")
const PORT = 8600 + Math.floor(Math.random() * 300)
const CHAIN = CHAIN_IDS.ELYSIUM_MAINNET
const WHYPE = getSeaportChainConfig(CHAIN).wrappedNative
const SAFE = "0x000000000000000000000000000000000000fee1" as Address

const elysiumFork = defineChain({
  id: CHAIN,
  name: "Elysium fork",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [`http://127.0.0.1:${PORT}`] } },
})

const seller = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000000a11ce")
const buyer = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000b0b")

const mockNftAbi = [
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "tokenId", type: "uint256" }], outputs: [] },
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "setApprovalForAll", stateMutability: "nonpayable", inputs: [{ name: "operator", type: "address" }, { name: "approved", type: "bool" }], outputs: [] },
] as const
const wethAbi = [{ type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] }] as const

const enabled = Boolean(RPC) && existsSync(ARTIFACT)
const client = createTestClient({ chain: elysiumFork, mode: "anvil", transport: http() }).extend(publicActions).extend(walletActions)

let anvil: ChildProcess | undefined
let nft: Address
const fee = { feeBps: 100, feeRecipient: SAFE }

async function times() {
  const block = await client.getBlock()
  return { startTime: block.timestamp - 60n, endTime: block.timestamp + 86_400n, salt: randomSalt() }
}

async function counter(account: Address) {
  return client.readContract({ address: SEAPORT_1_6_ADDRESS, abi: seaportAbi, functionName: "getCounter", args: [account] })
}

async function send(account: typeof seller, call: { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[]; value?: bigint }) {
  const hash = await client.writeContract({ ...call, account, chain: elysiumFork } as never)
  const receipt = await client.waitForTransactionReceipt({ hash })
  expect(receipt.status).toBe("success")
  return receipt
}

async function sign(c: OrderComponents, account: typeof seller): Promise<Hex> {
  return account.signTypedData(orderTypedData(c, CHAIN, SEAPORT_1_6_ADDRESS))
}

/** What the indexer reads from the OrderFulfilled events of a receipt. */
function fulfillments(receipt: TransactionReceipt) {
  return parseEventLogs({ abi: seaportAbi, eventName: "OrderFulfilled", logs: receipt.logs }).map((l) => ({ hash: l.args.orderHash, ...describeFulfillment(l.args) }))
}

const whypeBalance = (who: Address) => client.readContract({ address: WHYPE, abi: erc20Abi, functionName: "balanceOf", args: [who] })

describe.skipIf(!enabled)("Seaport on an Elysium mainnet fork", () => {
  beforeAll(async () => {
    anvil = spawn("anvil", ["--fork-url", RPC!, "--port", String(PORT), "--silent"], { stdio: "ignore" })
    for (let i = 0; i < 60; i++) {
      try {
        await client.getChainId()
        break
      } catch {
        await new Promise((r) => setTimeout(r, 500))
      }
    }
    for (const a of [seller.address, buyer.address]) await client.setBalance({ address: a, value: parseEther("100") })

    const artifact = JSON.parse(readFileSync(ARTIFACT, "utf8")) as { bytecode: { object: Hex } }
    const hash = await client.deployContract({ abi: mockNftAbi, bytecode: artifact.bytecode.object, account: seller, chain: elysiumFork })
    nft = getAddress((await client.waitForTransactionReceipt({ hash })).contractAddress!)
    for (const id of [1n, 2n, 3n]) await send(seller, { address: nft, abi: mockNftAbi, functionName: "mint", args: [seller.address, id] })
    await send(seller, { address: nft, abi: mockNftAbi, functionName: "setApprovalForAll", args: [SEAPORT_1_6_ADDRESS, true] })
  })

  afterAll(() => {
    anvil?.kill()
  })

  it("is the Elysium mainnet chain", async () => {
    expect(await client.getChainId()).toBe(CHAIN)
  })

  it("hashes orders exactly like Seaport's getOrderHash", async () => {
    const c = buildListing({ ...(await times()), counter: 0n, fee, seller: seller.address, collection: nft, tokenId: 1n, price: 123_456_789n, royalty: { recipient: buyer.address, amount: 1_000n } })
    const onChain = await client.readContract({ address: SEAPORT_1_6_ADDRESS, abi: seaportAbi, functionName: "getOrderHash", args: [c] })
    expect(orderHash(c)).toBe(onChain)
  })

  it("fills a listing and pays seller, fee and royalty to the wei", async () => {
    const price = parseEther("1.234567890123456789")
    const royalty = { recipient: "0x00000000000000000000000000000000c0ffee00" as Address, amount: parseEther("0.05") }
    const c = buildListing({ ...(await times()), counter: await counter(seller.address), fee, seller: seller.address, collection: nft, tokenId: 1n, price, royalty })
    const signature = await sign(c, seller)
    await validateOrder(c, signature, { chainId: CHAIN, seaport: SEAPORT_1_6_ADDRESS, currency: WHYPE, feeBps: 100, feeRecipient: SAFE, now: c.startTime }, client)

    const before = await Promise.all([seller.address, SAFE, royalty.recipient].map((a) => client.getBalance({ address: a })))
    const receipt = await send(buyer, fulfillOrderCall(SEAPORT_1_6_ADDRESS, c, signature))
    expect(fulfillments(receipt)).toEqual([{ hash: orderHash(c), collection: nft, tokenId: 1n, seller: seller.address, buyer: buyer.address, price, units: 1n }])
    const after = await Promise.all([seller.address, SAFE, royalty.recipient].map((a) => client.getBalance({ address: a })))

    const feeAmount = (price * 100n) / 10_000n
    expect(after[0] - before[0]).toBe(price - feeAmount - royalty.amount)
    expect(after[1] - before[1]).toBe(feeAmount)
    expect(after[2] - before[2]).toBe(royalty.amount)
    expect(await client.readContract({ address: nft, abi: mockNftAbi, functionName: "ownerOf", args: [1n] })).toBe(buyer.address)
  })

  it("lets the seller accept a WHYPE token offer", async () => {
    const price = parseEther("2")
    await send(buyer, { address: WHYPE, abi: wethAbi, functionName: "deposit", value: parseEther("10") })
    await send(buyer, { address: WHYPE, abi: erc20Abi, functionName: "approve", args: [SEAPORT_1_6_ADDRESS, 2n ** 256n - 1n] })
    await send(seller, { address: WHYPE, abi: erc20Abi, functionName: "approve", args: [SEAPORT_1_6_ADDRESS, 2n ** 256n - 1n] })

    const c = buildTokenOffer({ ...(await times()), counter: await counter(buyer.address), fee, bidder: buyer.address, collection: nft, tokenId: 2n, currency: WHYPE, price })
    const signature = await sign(c, buyer)
    const sellerBefore = await whypeBalance(seller.address)
    const receipt = await send(seller, fulfillOrderCall(SEAPORT_1_6_ADDRESS, c, signature))
    expect(fulfillments(receipt)).toEqual([{ hash: orderHash(c), collection: nft, tokenId: 2n, seller: seller.address, buyer: buyer.address, price, units: 1n }])

    expect((await whypeBalance(seller.address)) - sellerBefore).toBe(price - price / 100n)
    expect(await client.readContract({ address: nft, abi: mockNftAbi, functionName: "ownerOf", args: [2n] })).toBe(buyer.address)
  })

  it("fills a collection offer for 2 tokens one at a time, then stops", async () => {
    // Fresh tokens for the seller; 1 and 2 were sold in earlier tests.
    for (const id of [10n, 11n, 12n]) await send(seller, { address: nft, abi: mockNftAbi, functionName: "mint", args: [seller.address, id] })
    const perToken = parseEther("0.5")
    const c = buildCollectionOffer({ ...(await times()), counter: await counter(buyer.address), fee, bidder: buyer.address, collection: nft, currency: WHYPE, pricePerToken: perToken, quantity: 2n })
    const signature = await sign(c, buyer)

    const sellerBefore = await whypeBalance(seller.address)
    const first = await send(seller, fulfillCollectionOfferCall(SEAPORT_1_6_ADDRESS, c, signature, 10n))
    const second = await send(seller, fulfillCollectionOfferCall(SEAPORT_1_6_ADDRESS, c, signature, 11n))
    // Each partial fill reports one token at the per-token price.
    expect([...fulfillments(first), ...fulfillments(second)]).toEqual(
      [10n, 11n].map((tokenId) => ({ hash: orderHash(c), collection: nft, tokenId, seller: seller.address, buyer: buyer.address, price: perToken, units: 1n })),
    )
    expect((await whypeBalance(seller.address)) - sellerBefore).toBe(2n * (perToken - perToken / 100n))
    expect(await client.readContract({ address: nft, abi: mockNftAbi, functionName: "ownerOf", args: [11n] })).toBe(buyer.address)

    await expect(
      client.simulateContract({ ...fulfillCollectionOfferCall(SEAPORT_1_6_ADDRESS, c, signature, 12n), account: seller, chain: elysiumFork }),
    ).rejects.toThrow()
  })

  it("stops a listing after the seller increments the counter", async () => {
    const c = buildListing({ ...(await times()), counter: await counter(seller.address), fee, seller: seller.address, collection: nft, tokenId: 3n, price: parseEther("1") })
    const signature = await sign(c, seller)
    await send(seller, { address: SEAPORT_1_6_ADDRESS, abi: seaportAbi, functionName: "incrementCounter", args: [] })
    await expect(client.simulateContract({ ...fulfillOrderCall(SEAPORT_1_6_ADDRESS, c, signature), account: buyer, chain: elysiumFork })).rejects.toThrow()
  })
  it("submitOrder reads real chain state: accepts an owned, approved listing and rejects it after transfer", async () => {
    await send(seller, { address: nft, abi: mockNftAbi, functionName: "mint", args: [seller.address, 4n] })
    const t = await times()
    const c = buildListing({ ...t, counter: await counter(seller.address), fee, seller: seller.address, collection: nft, tokenId: 4n, price: parseEther("1") })
    const signature = await sign(c, seller)
    const rows: OrderRow[] = []
    const store = { feeConfig: async () => fee, save: async (r: OrderRow) => (rows.push(r), "id") }
    await submitOrder({ chainId: CHAIN, components: c, signature }, { client, store, now: t.startTime + 1n })
    expect(rows).toHaveLength(1)

    await send(seller, { address: nft, abi: [...mockNftAbi, { type: "function", name: "transferFrom", stateMutability: "nonpayable", inputs: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "tokenId", type: "uint256" }], outputs: [] }], functionName: "transferFrom", args: [seller.address, buyer.address, 4n] })
    await expect(submitOrder({ chainId: CHAIN, components: c, signature }, { client, store, now: t.startTime + 1n })).rejects.toMatchObject({ code: "owner" })
  })
})
