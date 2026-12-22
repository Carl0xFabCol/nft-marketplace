import { HoverLink } from "@/components/ui/HoverLink"

// An H built like one of the niches: pediment, two pilasters and an arch
// below the crossbar. app/icon.svg uses the same path.
export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <HoverLink href="/" className="brand" onClick={onClick} aria-label="Hypermarket home">
      <svg width="30" height="32" viewBox="0 0 60 64" fill="currentColor" aria-hidden="true">
        <path d="M30 0 60 15V21H0V15ZM5 26H21V34H39V26H55V57H59V64H39V51A9 9 0 0 0 21 51V64H1V57H5Z" />
      </svg>
      <span>Hypermarket</span>
    </HoverLink>
  )
}
