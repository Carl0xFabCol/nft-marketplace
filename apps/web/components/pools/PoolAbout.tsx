import { PairMark } from "@/components/ui/Emblem"
import { CopyButton } from "@/components/ui/CopyButton"
import { HoverLink } from "@/components/ui/HoverLink"
import { DATA_CHAIN_ID } from "@/lib/chainGuard"
import { explorerTokenUrl } from "@/lib/chains"
import { formatNumber, formatPercent } from "@/lib/uniswap/format"
import { feeLabel } from "@/lib/uniswap/pools"
import { isNative } from "@/lib/uniswap/tokens"
import type { PoolSummary } from "@/services/pools.service"
import { Eth } from "./Eth"
import { readablePrice } from "./price"

const short = (text: string) => `${text.slice(0, 6)}…${text.slice(-4)}`

/** What the pool holds, and where to find it. */
export function PoolAbout({ pool: { id, tokens, reserves, price } }: { pool: PoolSummary }) {
  const held = reserves[0] * price + reserves[1]
  const share = held > 0 ? (reserves[0] * price) / held : .5
  const shown = readablePrice(price, tokens)
  return (
    <section className="about">
      <h2>What it holds</h2>
      <div className="holdings">
        {tokens.map((token, i) => (
          <p key={token.address}><b>{formatNumber(reserves[i])} {token.symbol}</b> {formatPercent(i === 0 ? share : 1 - share)}</p>
        ))}
        <span aria-hidden><i style={{ width: `${share * 100}%` }} /></span>
      </div>
      <dl>
        <div><dt>Price</dt><dd>{formatNumber(shown.value)} {shown.unit}</dd></div>
        <div><dt>Pool ID</dt><dd>{short(id)} <CopyButton text={id} label="Copy the ID of the pool" /></dd></div>
        {tokens.map(({ address, symbol }) => (
          <div key={address}>
            <dt>{symbol}</dt>
            <dd>{isNative(address) ? "The currency of the network" : <><a href={explorerTokenUrl(address, DATA_CHAIN_ID)} target="_blank" rel="noreferrer">{short(address)}</a> <CopyButton text={address} label={`Copy the address of ${symbol}`} /></>}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function OtherPools({ pools }: { pools: PoolSummary[] }) {
  if (!pools.length) return null
  return (
    <section className="others">
      <h2>Other pools</h2>
      <div>
        {pools.map(({ id, tokens, key, apr, value }) => (
          <HoverLink key={id} href={`/pools/${id}`}>
            <span className="collection-id"><PairMark tokens={tokens} /><span>{tokens[0].symbol} / {tokens[1].symbol}<small>{feeLabel(key.fee)} fee</small></span></span>
            <dl>
              <div><dt>Est. APR</dt><dd className="apr">{apr === null ? "—" : formatPercent(apr)}</dd></div>
              <div><dt>Liquidity</dt><dd><Eth amount={value} /></dd></div>
            </dl>
          </HoverLink>
        ))}
      </div>
    </section>
  )
}
