"use client"

import { FaTimes } from "react-icons/fa"
import { ReactNode, RefObject, useEffect, useRef } from "react"
import { useTurn } from "./useTurn"

// components/ui/Modal.tsx
//
// Shared modal shell: backdrop + panel + optional header (icon, title,
// close button). Replaces the duplicated bg-click + motion markup that used to
// live in UserListCard, BuyCard, BidCard, ColBidCard and the wallet dialog.
//
// It fades in by itself (see [data-modal] in globals.css); a caller that wraps it
// in <Presence> gets the way out too. `id` becomes the backdrop id (`${id}-bg`)
// used for click-out detection.

export interface ModalProps {
  /** Becomes the backdrop id `${id}-bg` for click-out detection. Must be unique. */
  id: string
  onClose: () => void
  title?: string
  icon?: ReactNode
  children: ReactNode
  /** Extra classes appended to the panel (e.g. sizing: min-w / max-h). */
  panelClassName?: string
  /** Replaces the default backdrop classes entirely when provided. */
  backdropClassName?: string
  /** Extra classes appended to the header row. */
  headerClassName?: string
  /** The button it turns out of, like a card, and back into. Needs `closeMs={TURN_MS}` in <Presence>. */
  origin?: RefObject<HTMLElement | null>
}

export function Modal({ id, onClose, title, icon, children, panelClassName, backdropClassName, headerClassName, origin }: ModalProps) {
  const { card, front, back } = useTurn(origin)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const trigger = document.activeElement
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    }
  }, [])

  const content = (
    <>
      {title !== undefined && (
        <div className={`flex justify-between items-center p-4 ${headerClassName ?? ""}`}>
          <div className="flex items-center gap-3">
            {icon}
            <span className="dialog-title text-2xl">{title}</span>
          </div>
          <button aria-label="Close dialog" onClick={onClose} className="bg-transparent! text-(--text)! hover:opacity-75">
            <FaTimes className="opacity-75" />
          </button>
        </div>
      )}
      {children}
    </>
  )
  const dialog = (
    <div
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.stopPropagation()
          onClose()
        }
        if (event.key !== "Tab") return
        const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]'
        )).filter(node => node.getClientRects().length > 0)
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (!first || event.target === event.currentTarget || event.target === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first)?.focus()
        }
      }}
      className={`flex flex-col card rounded-2xl border border-(--text)/20 overflow-hidden ${origin ? "" : panelClassName ?? ""}`}
    >
      {origin ? <div ref={back} className="turn-back">{content}</div> : content}
    </div>
  )

  return (
    <div
      id={`${id}-bg`}
      data-modal={origin ? "turn" : ""}
      onClick={(e) => {
        if ((e.target as HTMLElement).id === `${id}-bg`) onClose()
      }}
      className={
        backdropClassName ??
        "fixed inset-0 bg-[#4a3a2466] backdrop-blur-sm flex justify-center items-center z-50"
      }
    >
      {origin ? (
        <div ref={card} className={`turn ${panelClassName ?? ""}`}>
          <div ref={front} className="turn-front" aria-hidden inert />
          {dialog}
        </div>
      ) : dialog}
    </div>
  )
}
