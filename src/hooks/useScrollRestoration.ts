import { useEffect, useLayoutEffect, useRef } from 'react'

function storageKey(routeKey: string): string {
  return `mn.scroll:${routeKey}`
}

/**
 * Whether the next screen to mount was reached through history (Back, the
 * back-swipe, a tab reset) or a page load, as opposed to a tap that opened it.
 * Only those restore a saved position; a tapped screen always opens at the top.
 * Starts true so a reload or an iOS tab eviction lands where it left off.
 */
let cameFromHistory = true
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => { cameFromHistory = true })
}

/**
 * Opens a screen at the top, or, when it was reached through history, restores
 * its saved scroll position once `ready` (its own data has rendered — restoring
 * against an empty, still-loading list is the usual way this class of feature
 * ends up flaky).
 *
 * The position is tracked on scroll and saved on unmount: by unmount time the
 * next screen is already in the DOM and a shorter one has clamped `scrollY`.
 * Saving ONLY on React's unmount cleanup is not enough either: a real page
 * reload or iOS Safari evicting a backgrounded tab destroys the JS context
 * before that cleanup ever runs. `pagehide` reliably fires in both cases on
 * iOS; `visibilitychange` is a fallback for WebKit versions where it hasn't.
 */
export function useScrollRestoration(routeKey: string, ready: boolean): void {
  const restore = useRef(false)
  const lastY = useRef(0)

  // Before paint, so a tapped screen never flashes at the previous screen's position.
  useLayoutEffect(() => {
    restore.current = cameFromHistory
    cameFromHistory = false
    if (!restore.current) window.scrollTo(0, 0)
    lastY.current = window.scrollY
  }, [routeKey])

  useEffect(() => {
    if (!ready) return

    const saved = sessionStorage.getItem(storageKey(routeKey))
    if (restore.current && saved !== null) window.scrollTo(0, Number(saved))
    lastY.current = window.scrollY

    const track = () => { lastY.current = window.scrollY }
    const save = () => {
      sessionStorage.setItem(storageKey(routeKey), String(lastY.current))
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') save()
    }

    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      save()
      window.removeEventListener('scroll', track)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [routeKey, ready])
}
