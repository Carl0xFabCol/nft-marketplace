import { TokenMark } from "@/components/ui/Emblem"
import { formatAmount } from "@/lib/uniswap/format"
import type { Deposit } from "./useDeposit"

/** One field per token. Typing in one fills in the other. */
export function DepositFields({ deposit, disabled = false }: { deposit: Deposit; disabled?: boolean }) {
  return (
    <div className="grid gap-3">
      {deposit.fields?.map(({ token, taken, text, balance, type, typeAll }) => taken ? (
        <div key={token.address}>
          <label className="field min-h-[58px]!">
            <TokenMark token={token} />
            <input
              className="text-xl font-medium" inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of ${token.symbol}`}
              value={text} disabled={disabled} maxLength={40} onChange={(e) => type(e.target.value)}
            />
            <span className="text-(--muted)">{token.symbol}</span>
          </label>
          {balance !== undefined && (
            <p className="note mt-1 text-right">Balance {formatAmount(balance, token.decimals)} <button type="button" className="quiet ml-1" disabled={disabled} onClick={typeAll}>Max</button></p>
          )}
        </div>
      ) : (
        <p className="note" key={token.address}>At this price, the range you chose does not take {token.symbol}.</p>
      ))}
    </div>
  )
}
