"use client"

import { useEffect, useState } from "react"
import { Check, Copy } from "lucide-react"

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    // Without permission to write there, nothing says it was copied.
    <button type="button" className="quiet copy" aria-label={copied ? "Copied" : label} title={label} onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  )
}
