// lib/demoMetadata.ts
// ERC-721 metadata for the public demo collection (FINAL_PLAN B4).
//
// Served by app/demo-metadata/[id]/route.ts. The collection's on-chain base URI
// is `https://<web-domain>/demo-metadata/`, so tokenURI(id) = base + id with no
// extension. Pure on purpose, so it is unit-tested without Next.

import { APP_NAME } from "@/lib/site"

/** Mirrors MAX_SUPPLY in packages/contracts/foundry/script/CreateDemoCollection.s.sol. */
export const DEMO_MAX_SUPPLY = 10_000

export const DEMO_PALETTES = ["Lagoon", "Ember", "Orchid", "Moss"] as const

export type DemoMetadata = {
  name: string
  description: string
  image: string
  external_url: string
  attributes: { trait_type: string; value: string | number }[]
}

/** Token ids start at 1 (Hyperc._nextTokenId). Canonical decimal only: no "01", "1.json", "+1". */
export function parseDemoTokenId(raw: string): number | null {
  if (!/^[1-9][0-9]{0,4}$/.test(raw)) return null
  const id = Number(raw)
  return id <= DEMO_MAX_SUPPLY ? id : null
}

export function demoPalette(id: number): (typeof DEMO_PALETTES)[number] {
  return DEMO_PALETTES[(id - 1) % DEMO_PALETTES.length]
}

/** `origin` is the absolute origin the request came in on (e.g. https://example.com). */
export function demoMetadata(id: number, origin: string): DemoMetadata {
  const palette = demoPalette(id)
  return {
    name: `${APP_NAME} Demo #${id}`,
    description: `A free test NFT from the ${APP_NAME} demo collection. Mint it, list it, bid on it and buy it on the testnet marketplace. It has no monetary value.`,
    image: `${origin}/demo-images/${palette.toLowerCase()}.svg`,
    external_url: `${origin}/launchpad`,
    attributes: [
      { trait_type: "Palette", value: palette },
      { trait_type: "Edition", value: id },
    ],
  }
}
