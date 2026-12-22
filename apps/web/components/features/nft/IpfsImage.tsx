"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { getGatewayCount, getGatewayForIpfsPath, getIpfsPath, reportGatewayFailure, reportGatewaySuccess, resolveIpfsUrl } from "@/lib/resolveIPFS"

interface Attempt {
  src: string | null | undefined
  gateway: number | null
  /** Failed loads of this source, so that a missing image stops after trying each gateway once. */
  failures: number
}

function firstAttempt(src: string | null | undefined): Attempt {
  const ipfsPath = src ? getIpfsPath(src) : null
  return { src, gateway: ipfsPath ? getGatewayForIpfsPath(ipfsPath) : 0, failures: 0 }
}

interface IpfsImageProps {
  src: string | null | undefined
  alt?: string
  className?: string
  /** Rendered width, for the placeholder. */
  sizes?: string
  /** For the main image of a page: loads at once, ahead of the others. */
  priority?: boolean
}

export function IpfsImage({ src, alt = "NFT", className = "", sizes = "(max-width: 680px) 46vw, 240px", priority = false }: IpfsImageProps) {
  const [attempt, setAttempt] = useState(() => firstAttempt(src))
  if (src !== attempt.src) setAttempt(firstAttempt(src))
  const { gateway, failures } = attempt

  const ipfsPath = src ? getIpfsPath(src) : null
  const attempts = ipfsPath ? getGatewayCount() : 1
  const imageUrl = !src || gateway === null || failures >= attempts ? null : resolveIpfsUrl(src, gateway)

  // An image in the HTML can fail before React listens to it. Load it again, to hear of it this time.
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const element = image.current
    if (element && imageUrl && element.complete && !element.naturalWidth) element.src = imageUrl
  }, [imageUrl])

  if (!imageUrl || gateway === null) {
    return <Image src="/art/nft-placeholder.webp" alt="No image" width={900} height={900} sizes={sizes} className="w-full h-full object-cover" />
  }

  return (
    // IPFS gateways are dynamic and not known at build time, so next/image
    // cannot optimize them; this <img> is the gateway-failover implementation.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={image}
      src={imageUrl}
      alt={alt}
      className={className}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => {
        if (ipfsPath) reportGatewaySuccess(ipfsPath, gateway)
      }}
      onError={() => {
        if (ipfsPath) reportGatewayFailure(gateway)
        const next = ipfsPath ? getGatewayForIpfsPath(ipfsPath) : null
        // With every gateway in its cooldown, go on to the one after this.
        setAttempt({ src, gateway: next !== null && next !== gateway ? next : (gateway + 1) % getGatewayCount(), failures: failures + 1 })
      }}
    />
  )
}
