// Server-side intake of a signed order: every check that decides whether an
// order may enter the order book, then one call to the store. Storage and RPC
// are injected so the same code runs in the web route, the indexer and tests.

import { erc20Abi, erc721Abi, isAddressEqual, type Address, type Hex, type PublicClient } from "viem"
import { getSeaportChainConfig } from "@marketplace/shared"
import { seaportAbi } from "./abi"
import type { FeeConfig } from "./fees"
import { orderHash } from "./eip712"
import { serializeOrderComponents, type OrderComponentsJson } from "./serialize"
import { OrderValidationError, validateOrder, type ValidatedOrder } from "./validate"
import type { OrderComponents } from "./types"

/** Arguments of the seaport_save_order database function. */
export type OrderRow = {
  chain_id: number
  order_hash: Hex
  seaport_address: Address
  kind: ValidatedOrder["kind"]
  offerer: Address
  collection_address: Address
  token_id: string | null
  price: string
  currency: Address
  quantity: number
  fee_amount: string
  royalty_amount: string
  counter: string
  start_time: string
  end_time: string
  components: OrderComponentsJson
  signature: Hex
}

export type OrderStore = {
  /** The fee in force on a chain, or null when the chain is not open. */
  feeConfig(chainId: number): Promise<FeeConfig | null>
  /** Saves the row and returns its id; saving the same order again returns the same id. */
  save(row: OrderRow): Promise<string>
}

export type ChainReader = Pick<PublicClient, "readContract" | "verifyTypedData">

export type SubmitResult = { id: string; orderHash: Hex; order: ValidatedOrder }

function fail(code: string, message: string): never {
  throw new OrderValidationError(code, message)
}

/** Total of the offered item (the bid amount, for offers). */
function offeredAmount(c: OrderComponents): bigint {
  return c.offer[0].endAmount
}

async function checkChainState(c: OrderComponents, v: ValidatedOrder, hash: Hex, seaport: Address, currency: Address, client: ChainReader) {
  const [counter, status] = await Promise.all([
    client.readContract({ address: seaport, abi: seaportAbi, functionName: "getCounter", args: [c.offerer] }),
    client.readContract({ address: seaport, abi: seaportAbi, functionName: "getOrderStatus", args: [hash] }),
  ])
  if (counter !== c.counter) fail("counter", "order was signed with an old counter")
  const [, isCancelled, totalFilled, totalSize] = status
  if (isCancelled) fail("cancelled", "order is cancelled on-chain")
  if (totalSize > 0n && totalFilled >= totalSize) fail("filled", "order is already filled")

  if (v.kind === "listing") {
    const tokenId = v.tokenId as bigint
    const [owner, approvedAll, approved] = await Promise.all([
      client.readContract({ address: v.collection, abi: erc721Abi, functionName: "ownerOf", args: [tokenId] }),
      client.readContract({ address: v.collection, abi: erc721Abi, functionName: "isApprovedForAll", args: [c.offerer, seaport] }),
      client.readContract({ address: v.collection, abi: erc721Abi, functionName: "getApproved", args: [tokenId] }),
    ])
    if (!isAddressEqual(owner, c.offerer)) fail("owner", "seller does not own the token")
    if (!approvedAll && !isAddressEqual(approved, seaport)) fail("approval", "Seaport is not approved to transfer the token")
    return
  }

  const amount = offeredAmount(c)
  const [balance, allowance] = await Promise.all([
    client.readContract({ address: currency, abi: erc20Abi, functionName: "balanceOf", args: [c.offerer] }),
    client.readContract({ address: currency, abi: erc20Abi, functionName: "allowance", args: [c.offerer, seaport] }),
  ])
  // A collection offer for several tokens only needs one token's worth up
  // front; Seaport pulls each fill separately. A smaller balance still makes
  // the order unusable, so require at least one unit.
  const needed = v.kind === "collection_offer" ? amount / v.quantity : amount
  if (balance < needed) fail("balance", "bidder balance is too low")
  if (allowance < needed) fail("allowance", "Seaport allowance is too low")
}

/**
 * Validates a signed order against the rules in force and the chain, then
 * stores it. Throws OrderValidationError with a stable code on rejection.
 */
export async function submitOrder(
  input: { chainId: number; components: OrderComponents; signature: Hex },
  deps: { client: ChainReader; store: OrderStore; now?: bigint },
): Promise<SubmitResult> {
  const { chainId, components: c, signature } = input
  let chain: ReturnType<typeof getSeaportChainConfig>
  try {
    chain = getSeaportChainConfig(chainId)
  } catch {
    fail("chain", `chain ${chainId} is not supported`)
  }
  const fee = await deps.store.feeConfig(chainId)
  if (!fee) fail("chain", `chain ${chainId} is not open for trading`)

  const now = deps.now ?? BigInt(Math.floor(Date.now() / 1000))
  const v = await validateOrder(
    c,
    signature,
    { chainId, seaport: chain.seaport, currency: chain.wrappedNative, feeBps: fee.feeBps, feeRecipient: fee.feeRecipient, now },
    deps.client,
  )
  const hash = orderHash(c)
  await checkChainState(c, v, hash, chain.seaport, chain.wrappedNative, deps.client)

  const row: OrderRow = {
    chain_id: chainId,
    order_hash: hash,
    seaport_address: chain.seaport,
    kind: v.kind,
    offerer: v.offerer,
    collection_address: v.collection,
    token_id: v.tokenId === null ? null : v.tokenId.toString(),
    price: v.price.toString(),
    currency: v.kind === "listing" ? "0x0000000000000000000000000000000000000000" : chain.wrappedNative,
    quantity: Number(v.quantity),
    fee_amount: v.fee.toString(),
    royalty_amount: v.royalty.toString(),
    counter: c.counter.toString(),
    start_time: c.startTime.toString(),
    end_time: c.endTime.toString(),
    components: serializeOrderComponents(c),
    signature: signature.toLowerCase() as Hex,
  }
  const id = await deps.store.save(row)
  return { id, orderHash: hash, order: v }
}
