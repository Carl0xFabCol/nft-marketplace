import { HoverLink } from "@/components/ui/HoverLink"
import { Brand } from "@/components/Brand"
import { Landscape } from "@/components/Landscape"
import { CollectionTiles } from "@/components/features/collections/CollectionTiles"
import { CollectionService } from "@/services/collections.service"
import { orNullInBuild, publicSupabase } from "@/lib/supabase/public"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

// Prerendered, and rendered again in the background at most once a minute.
export const revalidate = 60

const chain = chainLabel(DATA_CHAIN_ID)

// data-z is where the camera of the landscape stands, in metres down the road. Each
// step stops 16 m before a saint, who is on the other side (landscapeScene.ts).
const steps = [
  {
    title: "Get test funds", z: 46,
    text: <>Get test <NativeSymbol /> from the faucet, then connect your wallet on {chain} and sign in.</>,
    href: "/faucet", action: "Go to the faucet",
  },
  {
    title: "Buy or bid", z: 76,
    text: <>Buy an NFT at its asking price or place a bid. You can browse the marketplace without a wallet.</>,
    href: "/explore", action: "Explore NFTs",
  },
  {
    title: "Launch your own", z: 106,
    text: <>Choose a name and symbol for your collection, then set the supply, mint price and royalties.</>,
    href: "/launchpad", action: "Launch a collection",
  },
]

async function Highlights() {
  const top = await orNullInBuild(CollectionService.getTopCollectionsByVolume(publicSupabase, DATA_CHAIN_ID, 4))
  if (!top?.length) return (
    <p className="frame empty">
      {top ? "No collections have traded yet." : "Collection highlights are unavailable."}{" "}
      <HoverLink href="/launchpad">Open the launchpad</HoverLink>
    </p>
  )
  return <CollectionTiles collections={top} />
}

export default function Home() {
  return (
    <>
      <Landscape>
        <section className="arrival" data-z={0}>
          <div className="frame arrival-copy">
            <h1>Every collection <br />finds its market</h1>
            <div>
              <p>Buy, sell and launch NFT collections on the {chain} testnet.</p>
              <div className="hero-buttons">
                <HoverLink href="/explore" className="action">Explore NFTs</HoverLink>
                <HoverLink href="/launchpad" className="action secondary">Launch a collection</HoverLink>
              </div>
            </div>
          </div>
        </section>
        <section className="guide frame">
          <h2 id="guide">How it works</h2>
          <ul>
            {steps.map(({ title, z, text, href, action }) => (
              <li key={title} data-z={z}>
                <h3>{title}</h3>
                <p>{text}</p>
                <HoverLink href={href}>{action}</HoverLink>
              </li>
            ))}
          </ul>
        </section>
        <div className="threshold" data-z={178} />
      </Landscape>
      <section id="featured" className="highlights">
        <div className="section-title">
          <div className="frame">
            <h2>Featured collections</h2>
            <HoverLink href="/collections">View all collections</HoverLink>
          </div>
        </div>
        <Highlights />
      </section>
      <footer className="frame home-footer">
        <Brand />
        <nav aria-label="Footer">
          <HoverLink href="/explore">Marketplace</HoverLink>
          <HoverLink href="/launchpad">Launchpad</HoverLink>
          <HoverLink href="/faucet">Faucet</HoverLink>
        </nav>
      </footer>
    </>
  )
}
