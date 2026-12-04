import { useEffect, useState, type RefObject } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

/** The layout switches below 900px wide. */
export const PHONE_QUERY = '(max-width: 899.98px)'

/**
 * Closes a popover on Escape and on a pointer press outside it. The anchor
 * (the button that opened it) counts as inside, so it can toggle.
 */
export function useDismiss(open: boolean, close: () => void, refs: readonly RefObject<HTMLElement | null>[]): void {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (refs.every((r) => r.current === null || !r.current.contains(t))) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open, close, refs])
}
