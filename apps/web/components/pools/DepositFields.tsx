import type { ReactNode } from "react"
import { AmountSlab } from "@/components/swap/AmountSlab"
import type { Deposit } from "./useDeposit"

/** One slab per token. Typing in one fills in the other. `aside` goes at the top of the first. */
export function DepositFields({ deposit, disabled = false, aside }: { deposit: Deposit; disabled?: boolean; aside?: ReactNode }) {
  return (
    <div className="grid gap-[10px]">
      {deposit.fields?.map(({ token, taken, text, balance, type, usePart }, i) => (
        <AmountSlab key={token.address} title="You deposit" token={token} balance={taken ? balance : undefined} disabled={disabled} onPart={taken ? usePart : undefined} aside={i === 0 && aside}>
          {taken ? (
            <input
              className="figure" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of ${token.symbol} to deposit`}
              value={text} maxLength={40} onChange={(e) => type(e.target.value)}
            />
          ) : <p className="note">At this price, the range you chose does not take {token.symbol}.</p>}
        </AmountSlab>
      ))}
    </div>
  )
}
