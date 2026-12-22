import { useLayoutEffect, useRef } from "react"

/**
 * Slides an accent bar behind the main menu, which shows only through the letters
 * (see "Main menu" in globals.css). All the words look onto the same bar, so on its
 * way to the current page it lights up the ones in between, letter by letter.
 */
export function useNavBar(current: string | undefined) {
  const nav = useRef<HTMLElement>(null)
  const placed = useRef<{ current?: string; layout?: string }>({})

  useLayoutEffect(() => {
    const element = nav.current
    if (!element) return
    function place(slide: boolean) {
      if (!element) return
      const links = Array.from(element.querySelectorAll<HTMLElement>("a"))
      // Offsets ignore transforms, so the enlarged word does not disturb them.
      const layout = links.map(link => `${link.offsetLeft} ${link.offsetWidth}`).join()
      if (!slide && layout === placed.current.layout) return
      placed.current.layout = layout
      if (!slide) element.style.transition = "none"
      for (const link of links) link.style.setProperty("--word-x", `${link.offsetLeft}px`)
      const target = links.find(link => link.hasAttribute("aria-current"))
      // Pages outside the menu close the bar where it was.
      if (target) element.style.setProperty("--bar-x", `${target.offsetLeft}px`)
      element.style.setProperty("--bar-width", `${target?.offsetWidth ?? 0}px`)
      element.dataset.bar = ""
      if (!slide) {
        // Apply the jump before transitions come back.
        void getComputedStyle(element).getPropertyValue("--bar-x")
        element.style.transition = ""
      }
    }
    // The first word to be selected has nowhere to come from.
    const moved = placed.current.current !== undefined && placed.current.current !== current
    if (!moved) placed.current.layout = undefined
    place(moved)
    if (current) placed.current.current = current
    const sizes = new ResizeObserver(() => place(false))
    sizes.observe(element)
    return () => sizes.disconnect()
  }, [current])

  return nav
}
