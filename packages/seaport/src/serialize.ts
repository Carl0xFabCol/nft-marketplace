// JSON form of OrderComponents. Amounts travel as decimal strings so no wei
// value ever passes through a JS Number.

import { getAddress, isAddress, isHex, type Address, type Hex } from "viem"
import { OrderValidationError } from "./validate"
import type { ConsiderationItem, ItemType, OfferItem, OrderComponents, OrderType } from "./types"

type Json = Record<string, unknown>

export type OfferItemJson = { itemType: number; token: string; identifierOrCriteria: string; startAmount: string; endAmount: string }
export type ConsiderationItemJson = OfferItemJson & { recipient: string }
export type OrderComponentsJson = {
  offerer: string
  zone: string
  offer: OfferItemJson[]
  consideration: ConsiderationItemJson[]
  orderType: number
  startTime: string
  endTime: string
  zoneHash: string
  salt: string
  conduitKey: string
  counter: string
}

const MAX_ITEMS = 8
const UINT256_MAX = (1n << 256n) - 1n

function bad(field: string): never {
  throw new OrderValidationError("format", `invalid ${field}`)
}

function obj(v: unknown, field: string): Json {
  if (typeof v !== "object" || v === null || Array.isArray(v)) bad(field)
  return v as Json
}

function uint(v: unknown, field: string): bigint {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v)
  if (typeof v !== "string" || !/^[0-9]{1,78}$/.test(v)) bad(field)
  const n = BigInt(v)
  if (n > UINT256_MAX) bad(field)
  return n
}

function small(v: unknown, field: string, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max) bad(field)
  return v
}

function address(v: unknown, field: string): Address {
  if (typeof v !== "string" || !isAddress(v, { strict: false })) bad(field)
  return getAddress(v)
}

function bytes32(v: unknown, field: string): Hex {
  if (typeof v !== "string" || !isHex(v) || v.length !== 66) bad(field)
  return v.toLowerCase() as Hex
}

function offerItem(v: unknown, field: string): OfferItem {
  const o = obj(v, field)
  return {
    itemType: small(o.itemType, `${field}.itemType`, 5) as ItemType,
    token: address(o.token, `${field}.token`),
    identifierOrCriteria: uint(o.identifierOrCriteria, `${field}.identifierOrCriteria`),
    startAmount: uint(o.startAmount, `${field}.startAmount`),
    endAmount: uint(o.endAmount, `${field}.endAmount`),
  }
}

function items<T>(v: unknown, field: string, parse: (x: unknown, f: string) => T): T[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ITEMS) bad(field)
  return v.map((x, i) => parse(x, `${field}[${i}]`))
}

/** Parses untrusted JSON into OrderComponents. Throws OrderValidationError("format"). */
export function parseOrderComponents(v: unknown): OrderComponents {
  const o = obj(v, "order")
  return {
    offerer: address(o.offerer, "offerer"),
    zone: address(o.zone, "zone"),
    offer: items(o.offer, "offer", offerItem),
    consideration: items(o.consideration, "consideration", (x, f): ConsiderationItem => ({
      ...offerItem(x, f),
      recipient: address(obj(x, f).recipient, `${f}.recipient`),
    })),
    orderType: small(o.orderType, "orderType", 4) as OrderType,
    startTime: uint(o.startTime, "startTime"),
    endTime: uint(o.endTime, "endTime"),
    zoneHash: bytes32(o.zoneHash, "zoneHash"),
    salt: uint(o.salt, "salt"),
    conduitKey: bytes32(o.conduitKey, "conduitKey"),
    counter: uint(o.counter, "counter"),
  }
}

function offerItemJson(i: OfferItem): OfferItemJson {
  return {
    itemType: i.itemType,
    token: i.token,
    identifierOrCriteria: i.identifierOrCriteria.toString(),
    startAmount: i.startAmount.toString(),
    endAmount: i.endAmount.toString(),
  }
}

export function serializeOrderComponents(c: OrderComponents): OrderComponentsJson {
  return {
    offerer: c.offerer,
    zone: c.zone,
    offer: c.offer.map(offerItemJson),
    consideration: c.consideration.map((i) => ({ ...offerItemJson(i), recipient: i.recipient })),
    orderType: c.orderType,
    startTime: c.startTime.toString(),
    endTime: c.endTime.toString(),
    zoneHash: c.zoneHash,
    salt: c.salt.toString(),
    conduitKey: c.conduitKey,
    counter: c.counter.toString(),
  }
}
