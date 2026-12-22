import { HoverLink } from "@/components/ui/HoverLink"
import { Brand } from "@/components/Brand"
import { Facade } from "@/components/Facade"
import { PatronsHero } from "@/components/PatronsHero"
import { CollectionTiles } from "@/components/features/collections/CollectionTiles"
import { CollectionService } from "@/services/collections.service"
import { orNullInBuild, publicSupabase } from "@/lib/supabase/public"
import { chainLabel, DATA_CHAIN_ID } from "@/lib/chainGuard"
import { NativeSymbol } from "@/components/ui/NativeSymbol"

// Prerendered, and rendered again in the background at most once a minute.
export const revalidate = 60

const chain = chainLabel(DATA_CHAIN_ID)

const steps = [
  {
    title: "Get test funds",
    text: <>Get test <NativeSymbol /> from the faucet, then connect your wallet on {chain} and sign in.</>,
    href: "/faucet", action: "Go to the faucet",
  },
  {
    title: "Buy or bid",
    text: <>Buy an NFT at its asking price or place a bid. You can browse the marketplace without a wallet.</>,
    href: "/explore", action: "Explore NFTs",
  },
  {
    title: "Launch your own",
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
      <Facade>
        <PatronsHero />
        <section id="guide" className="guide">
          <h2>How it works</h2>
          <ul className="steps">
            {steps.map(({ title, text, href, action }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
                <HoverLink href={href}>{action}</HoverLink>
              </li>
            ))}
          </ul>
        </section>
        <section id="featured" className="highlights">
          <div className="section-title">
            <div className="frame">
              <h2>Featured collections</h2>
              <HoverLink href="/collections">View all collections</HoverLink>
            </div>
          </div>
          <Highlights />
        </section>
      </Facade>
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
