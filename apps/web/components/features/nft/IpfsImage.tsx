"use client"

import Image, { getImageProps } from "next/image"
import { useEffect, useRef, useState } from "react"
import { getGatewayCount, getGatewayForIpfsPath, getIpfsPath, isGatewayOptimized, reportGatewayFailure, reportGatewaySuccess, resolveIpfsUrl } from "@/lib/resolveIPFS"

interface Attempt {
  src: string | null | undefined
  gateway: number | null
  /** Failed loads of this source, so that a missing image stops after trying each gateway once. */
  failures: number
  /** Through the image optimizer, or straight from the gateway once that has failed. */
  small: boolean
}

function firstAttempt(src: string | null | undefined): Attempt {
  const ipfsPath = src ? getIpfsPath(src) : null
  const gateway = ipfsPath ? getGatewayForIpfsPath(ipfsPath) : 0
  return { src, gateway, failures: 0, small: !!ipfsPath && gateway !== null && isGatewayOptimized(gateway) }
}

interface IpfsImageProps {
  src: string | null | undefined
  alt?: string
  className?: string
  /** Rendered width. */
  sizes?: string
  /** For the main image of a page: loads at once, ahead of the others. */
  priority?: boolean
}

export function IpfsImage({ src, alt = "NFT", className = "", sizes = "(max-width: 680px) 46vw, 240px", priority = false }: IpfsImageProps) {
  const [attempt, setAttempt] = useState(() => firstAttempt(src))
  if (src !== attempt.src) setAttempt(firstAttempt(src))
  const { gateway, failures, small } = attempt

  const ipfsPath = src ? getIpfsPath(src) : null
  const attempts = ipfsPath ? getGatewayCount() : 1
  const imageUrl = !src || gateway === null || failures >= attempts ? null : resolveIpfsUrl(src, gateway)

  const { src: shownUrl, srcSet } = imageUrl && small ? getImageProps({ src: imageUrl, alt, width: 640, height: 640, sizes }).props : { src: imageUrl ?? undefined, srcSet: undefined }

  // An image in the HTML can fail before React listens to it. Load it again, to hear of it this time.
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const element = image.current
    if (element && shownUrl && element.complete && !element.naturalWidth) element.src = shownUrl
  }, [shownUrl])

  if (!imageUrl || gateway === null) {
    return <Image src="/art/day/nft-placeholder.webp" alt="No image" width={900} height={900} sizes={sizes} className="w-full h-full object-cover" />
  }

  return (
    // The next gateway takes over when one fails, which next/image cannot do.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={image}
      sizes={srcSet && sizes}
      srcSet={srcSet}
      src={shownUrl}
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
        // The optimizer refuses some formats, and gives up on a slow gateway.
        if (small) return setAttempt({ ...attempt, small: false })
        if (ipfsPath) reportGatewayFailure(gateway)
        const next = ipfsPath ? getGatewayForIpfsPath(ipfsPath) : null
        // With every gateway in its cooldown, go on to the one after this.
        setAttempt({ src, gateway: next !== null && next !== gateway ? next : (gateway + 1) % getGatewayCount(), failures: failures + 1, small: false })
      }}
    />
  )
}
