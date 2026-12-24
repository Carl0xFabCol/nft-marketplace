import Image from "next/image"
import type { CSSProperties } from "react"
import { LOGO_DETAILED, LOGO_SMALL } from "@/lib/logo"
import { listedToken, type Token } from "@/lib/uniswap/tokens"

/** The color of each coin. The drawings are in public/coins; MARKET has our logo. */
const COLORS: Record<string, string> = {
  ETH: "#627eea",
  USDC: "#2775ca",
  EURC: "#0b53bf",
  LINK: "#2a5ada",
  UNI: "#ff007a",
  MARKET: "#91e6cf",
}

/** Drawn in a box of 100 x 100, in one color: the light does the rest. */
const EMBLEMS = {
  /** A temple front: what stays put. */
  temple: <path d="M50 14 88 32V39H12V32ZM20 44H31V76H20ZM44.500 44H55.500V76H44.500ZM69 44H80V76H69ZM12 80H88V88H12Z" />,
} as const

/** The light that carves the emblems. Once per page, before any of them. */
export function Carving() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <filter id="carve" x="-30%" y="-30%" width="170%" height="170%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="edge" />
        <feGaussianBlur in="SourceAlpha" stdDeviation="4" result="body" />
        <feComposite in="edge" in2="body" operator="arithmetic" k2=".5" k3=".5" result="height" />
        <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="4" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .09 0 0 0 0" result="grain" />
        <feComposite in="height" in2="grain" operator="arithmetic" k2="1" k3=".8" result="rough" />
        <feDiffuseLighting in="rough" surfaceScale="7" diffuseConstant="1.2" lightingColor="#e3cfa6">
          <feDistantLight azimuth="235" elevation="42" />
        </feDiffuseLighting>
        <feComposite in2="SourceAlpha" operator="in" result="stone" />
        <feDropShadow in="SourceAlpha" dx="4" dy="6" stdDeviation="4" floodColor="#5b4325" floodOpacity=".45" result="shadow" />
        <feMerge><feMergeNode in="shadow" /><feMergeNode in="stone" /></feMerge>
      </filter>
    </svg>
  )
}

export const Emblem = ({ name }: { name: keyof typeof EMBLEMS }) => (
  <svg className="emblem" viewBox="0 0 100 100" aria-hidden><g filter="url(#carve)">{EMBLEMS[name]}</g></svg>
)

/** With its address when there is one: anybody can take the symbol of another token, but not its coin. */
type Minted = Pick<Token, "symbol"> & Partial<Pick<Token, "address">>

function Coin({ token: { symbol, address }, large = false }: { token: Minted; large?: boolean }) {
  const color = !address || listedToken(address) ? COLORS[symbol] : undefined
  return (
    <span className={large ? "coin coin-large" : "coin"} style={color ? { "--coin": color } as CSSProperties : undefined} aria-hidden>
      <span>
        {!color ? <b>{symbol.slice(0, 1).toUpperCase()}</b>
          : symbol === "MARKET" ? <svg viewBox="0 0 100 100"><path fillRule="evenodd" transform="translate(23.800 21.500) scale(.82)" d={large ? LOGO_DETAILED : LOGO_SMALL} /></svg>
          : <Image src={`/coins/${symbol.toLowerCase()}.svg`} alt="" width={32} height={32} loading="eager" />}
      </span>
    </span>
  )
}

/** A token as a large coin. */
export const TokenEmblem = ({ token }: { token: Minted }) => <Coin token={token} large />

/** A token next to its name, in lists and buttons. */
export const TokenMark = ({ token }: { token: Minted }) => <Coin token={token} />

/** The two tokens of a pool, one in front of the other. */
export function PairMark({ tokens }: { tokens: readonly [Minted, Minted] }) {
  return <span className="pair-mark"><Coin token={tokens[0]} /><Coin token={tokens[1]} /></span>
}
