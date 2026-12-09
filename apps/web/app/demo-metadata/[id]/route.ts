import { NextRequest, NextResponse } from "next/server"
import { demoMetadata, parseDemoTokenId } from "@/lib/demoMetadata"

// tokenURI target of the demo collection: GET /demo-metadata/<tokenId>.
// Metadata is a pure function of the id, so it is safe to cache.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = parseDemoTokenId((await params).id)
  if (id === null) {
    return NextResponse.json({ error: "Unknown token" }, { status: 404 })
  }

  return NextResponse.json(demoMetadata(id, req.nextUrl.origin), {
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
      // Wallets and marketplaces fetch metadata cross-origin.
      "Access-Control-Allow-Origin": "*",
    },
  })
}
