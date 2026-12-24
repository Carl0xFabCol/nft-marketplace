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
  /** An hourglass: what is waiting. */
  hourglass: <path fillRule="evenodd" d="M24 12H76V20H71V28C71 38 63 44 57 50 63 56 71 62 71 72V80H76V88H24V80H29V72C29 62 37 56 43 50 37 44 29 38 29 28V20H24ZM37 20V28C37 34 44 39 50 45 56 39 63 34 63 28V20ZM50 58C44 63 37 67 37 73V80H63V73C63 67 56 63 50 58Z" />,
  /** Coins in a pile: what has been earned. */
  coins: <path fillRule="evenodd" d="M50 12C66 12 78 18 78 26S66 40 50 40 22 34 22 26 34 12 50 12ZM50 20C40 20 33 23 33 26S40 32 50 32 67 29 67 26 60 20 50 20ZM22 37C28 43 38 46 50 46S72 43 78 37V45C78 53 66 59 50 59S22 53 22 45ZM22 56C28 62 38 65 50 65S72 62 78 56V64C78 72 66 78 50 78S22 72 22 64ZM22 74C28 80 38 83 50 83S72 80 78 74V80C78 87 66 92 50 92S22 87 22 80Z" />,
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
        <feDiffuseLighting in="rough" surfaceScale="7" diffuseConstant="1.2" lightingColor="#7fa594">
          <feDistantLight azimuth="235" elevation="42" />
        </feDiffuseLighting>
        <feComposite in2="SourceAlpha" operator="in" result="stone" />
        <feDropShadow in="SourceAlpha" dx="4" dy="6" stdDeviation="4" floodColor="#000" floodOpacity=".6" result="shadow" />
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
