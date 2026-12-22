"use client"

import { FaTimes } from "react-icons/fa"
import { ReactNode, useEffect, useRef } from "react"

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
}

export function Modal({ id, onClose, title, icon, children, panelClassName, backdropClassName, headerClassName }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const trigger = document.activeElement
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    }
  }, [])

  return (
    <div
      id={`${id}-bg`}
      data-modal=""
      onClick={(e) => {
        if ((e.target as HTMLElement).id === `${id}-bg`) onClose()
      }}
      className={
        backdropClassName ??
        "fixed inset-0 bg-black/50 backdrop-blur-sm flex justify-center items-center z-50"
      }
    >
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
        className={`flex flex-col card rounded-2xl border border-(--text)/20 overflow-hidden ${panelClassName ?? ""}`}
      >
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
      </div>
    </div>
  )
}
