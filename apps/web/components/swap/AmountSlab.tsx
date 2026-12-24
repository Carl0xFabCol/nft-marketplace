import type { ReactNode, Ref } from "react"
import { ChevronDown } from "lucide-react"
import { TokenMark } from "@/components/ui/Emblem"
import { formatAmount } from "@/lib/uniswap/format"
import type { Token } from "@/lib/uniswap/tokens"

const PARTS = [{ label: "25%", percent: 25 }, { label: "50%", percent: 50 }, { label: "Max", percent: 100 }]

interface Props {
  title: string
  token: Token
  balance?: bigint
  /** What the balance is, when it is not in the wallet. */
  held?: string
  disabled?: boolean
  /** Opens the list of tokens, out of the button. Without it, the token is fixed. */
  onChoose?: () => void
  /** The button that opens it. */
  chooser?: Ref<HTMLButtonElement>
  /** Uses a percentage of the balance. */
  onPart?: (percent: number) => void
  /** Opposite the title. */
  aside?: ReactNode
  /** The amount: a field or a figure. */
  children: ReactNode
}

/** An amount of a token, on a slab of the wall. Used to swap, to deposit and to stake. */
export function AmountSlab({ title, token, balance, held = "Balance", disabled = false, onChoose, chooser, onPart, aside, children }: Props) {
  const mark = <><TokenMark token={token} /> <span className="truncate">{token.symbol}</span></>
  return (
    <section className="slab" aria-label={title} inert={disabled}>
      <header><h2>{title}</h2>{aside}</header>
      <div>
        {children}
        {onChoose
          ? <button ref={chooser} type="button" className="token-pill" onClick={onChoose} aria-label={`${title}: ${token.symbol}. Choose another token`}>{mark} <ChevronDown size={17} /></button>
          : <span className="token-pill">{mark}</span>}
      </div>
      <footer>
        <span>{balance === undefined ? token.name : `${held} ${formatAmount(balance, token.decimals)}`}</span>
        {onPart && balance !== undefined && balance > 0n && PARTS.map(({ label, percent }) => (
          <button key={label} type="button" aria-label={`Use ${percent}% of your ${token.symbol}`} onClick={() => onPart(percent)}>{label}</button>
        ))}
      </footer>
    </section>
  )
}
