import { useContext, useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { PresenceContext, TURN_MS } from "./Presence"

const EASING = "cubic-bezier(.45,0,.15,1)"

const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Turns a button over, like a card, into the dialog it opens, and back once <Presence> closes it.
 * Its front is a copy of the button, taken each time: the button may have changed meanwhile, or
 * even be another one, if the choice mounts its form again.
 * The size is animated for real, so that borders keep their width and corners their shape; what
 * is on each side only scales. Without `origin`, or with reduced motion, nothing moves.
 */
export function useTurn(origin?: RefObject<HTMLElement | null>) {
  const open = useContext(PresenceContext)
  const card = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  const running = useRef<Animation[]>([])
  const hidden = useRef<HTMLElement>(null)

  // The button comes back when the card goes.
  useLayoutEffect(() => () => {
    hidden.current?.style.removeProperty("visibility")
    running.current.forEach((animation) => animation.cancel())
    running.current = []
  }, [])

  useLayoutEffect(() => {
    const button = origin?.current
    if (!button || !card.current || !front.current || !back.current || stillness()) return
    button.style.setProperty("visibility", "hidden")
    hidden.current = button

    // Closed halfway: it goes back the way it came.
    if (!open && running.current.length) {
      front.current.firstElementChild?.replaceChildren(...button.cloneNode(true).childNodes)
      running.current.forEach((animation) => animation.reverse())
      return
    }

    const from = button.getBoundingClientRect()
    const to = card.current.getBoundingClientRect()
    const inside = back.current.offsetWidth
    const copy = button.cloneNode(true) as HTMLElement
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
          width: `${from.width}px`, height: `${from.height}px`, borderRadius: getComputedStyle(button).borderRadius, boxShadow: "0 0 0 #0000",
          transform: `translate(${x}px, ${y}px) perspective(1200px) rotateX(-180deg)`,
        },
        { width: `${to.width}px`, height: `${to.height}px`, transform: "translate(0px, 0px) perspective(1200px) rotateX(0deg)" },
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
  useEffect(() => () => origin?.current?.focus({ preventScroll: true }), [origin])

  return { card, front, back }
}
