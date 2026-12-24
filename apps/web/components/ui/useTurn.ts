import { useContext, useEffect, useLayoutEffect, useRef } from "react"
import { PresenceContext, TURN_MS } from "./Presence"

const EASING = "cubic-bezier(.45,0,.15,1)"

const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Turns a button over, like a card, into the dialog it opens, and back once <Presence> closes it.
 * Its front is a copy of the button, taken each time, as the button may have changed meanwhile.
 * The size is animated for real, so that borders keep their width and corners their shape; what
 * is on each side only scales. Without `origin`, or with reduced motion, nothing moves.
 */
export function useTurn(origin?: HTMLElement) {
  const open = useContext(PresenceContext)
  const card = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  const running = useRef<Animation[]>([])

  // The button is away for as long as the card is here.
  useLayoutEffect(() => {
    if (!origin || stillness()) return
    origin.style.setProperty("visibility", "hidden")
    return () => {
      origin.style.removeProperty("visibility")
      running.current.forEach((animation) => animation.cancel())
      running.current = []
    }
  }, [origin])

  useLayoutEffect(() => {
    if (!origin?.isConnected || !card.current || !front.current || !back.current || stillness()) return

    // Closed halfway: it goes back the way it came.
    if (!open && running.current.length) {
      front.current.firstElementChild?.replaceChildren(...origin.cloneNode(true).childNodes)
      running.current.forEach((animation) => animation.reverse())
      return
    }

    const from = origin.getBoundingClientRect()
    const to = card.current.getBoundingClientRect()
    const inside = back.current.offsetWidth
    const copy = origin.cloneNode(true) as HTMLElement
    copy.style.cssText = `width: ${from.width}px; height: ${from.height}px; max-width: none; background: none; border-color: transparent`
    front.current.replaceChildren(copy)

    const turn = (element: HTMLElement, small: Keyframe, large: Keyframe) =>
      element.animate(open ? [small, large] : [large, small], { duration: TURN_MS, easing: EASING, fill: "both" })
    const x = from.x + from.width / 2 - to.x - to.width / 2
    const y = from.y + from.height / 2 - to.y - to.height / 2
    const animations = [
      turn(
        card.current,
        {
          width: `${from.width}px`, height: `${from.height}px`, borderRadius: getComputedStyle(origin).borderRadius, boxShadow: "0 0 0 #0000",
          transform: `translate(${x}px, ${y}px) perspective(1200px) rotateY(-180deg)`,
        },
        { width: `${to.width}px`, height: `${to.height}px`, transform: "translate(0px, 0px) perspective(1200px) rotateY(0deg)" },
      ),
      turn(copy, { scale: 1 }, { scale: to.width / from.width }),
      turn(back.current, { width: `${inside}px`, scale: from.width / to.width }, { width: `${inside}px`, scale: 1 }),
      // No scrollbar until it is open.
      turn(back.current.parentElement!, { overflow: "hidden" }, { overflow: "hidden" }),
    ]
    running.current = animations
    // Once open it is as tall as what it holds, which changes as one searches.
    if (open) animations[0].onfinish = () => {
      if (animations[0].playbackRate < 0) return
      animations.forEach((animation) => animation.cancel())
      running.current = []
    }
  }, [origin, open])

  // The layout effects have brought the button back by now: a hidden one takes no focus.
  useEffect(() => () => origin?.focus({ preventScroll: true }), [origin])

  return { card, front, back }
}
