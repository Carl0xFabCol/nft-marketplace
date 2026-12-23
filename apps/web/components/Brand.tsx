import { HoverLink } from "@/components/ui/HoverLink"
import { LOGO } from "@/lib/logo"

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <HoverLink href="/" className="brand" onClick={onClick} aria-label="Hypermarket home">
      <svg width="32" height="32" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d={LOGO} />
      </svg>
      <span>Hypermarket</span>
    </HoverLink>
  )
}
