import { useLayoutEffect, useRef } from 'react'

function storageKey(routeKey: string): string {
  return `mn.scroll:${routeKey}`
}

/**
 * How the app last changed screen, set by App's router: 'forward' for a tap
 * that opened a screen (or a tab), 'back' for Back, the back-swipe or a
 * load/rehydrate. Only 'back' restores a saved position; a tapped screen
 * always opens at the top. Starts 'back' so a reload or an iOS tab eviction
 * lands where it left off. Read, never consumed, so StrictMode's double
 * effects and popstates that change no screen (closing a modal) can't skew it.
 */
let navigation: 'forward' | 'back' = 'back'
export function setNavigation(kind: 'forward' | 'back'): void {
  navigation = kind
}
export function lastNavigation(): 'forward' | 'back' {
  return navigation
}

/**
 * Opens a screen at the top, or, when it was reached by going back, restores
 * its saved scroll position once `ready` (its own data has rendered — restoring
 * against an empty, still-loading list is the usual way this class of feature
 * ends up flaky).
 *
 * Restores at most once per visit, and not at all if the user has already
 * scrolled by hand (wheel, touch or keys) while the screen was still loading,
 * so a late answer never yanks them back.
 *
 * The position is tracked from the first render, ready or not, and saved on
 * cleanup: by unmount time the next screen is already in the DOM and a shorter
 * one has clamped `scrollY`. While a restore is still owed, the saved position
 * is left alone, so leaving before the data loads doesn't overwrite it with the
 * top. Saving ONLY on React's unmount cleanup is not enough either: a real page
 * reload or iOS Safari evicting a backgrounded tab destroys the JS context
 * before that cleanup ever runs. `pagehide` reliably fires in both cases on
 * iOS; `visibilitychange` is a fallback for WebKit versions where it hasn't.
 */
export function useScrollRestoration(routeKey: string, ready: boolean): void {
  const owed = useRef(false)
  const movedByHand = useRef(false)
  const y = useRef(0)

  // Before paint, so a tapped screen never flashes at the previous screen's position.
  useLayoutEffect(() => {
    owed.current = navigation === 'back' && sessionStorage.getItem(storageKey(routeKey)) !== null
    movedByHand.current = false
    if (navigation !== 'back') window.scrollTo(0, 0)
  }, [routeKey])

  // A layout effect too, so on a routeKey change its cleanup saves the old key
  // before the effect above scrolls to the top (React runs every layout cleanup first).
  useLayoutEffect(() => {
    y.current = window.scrollY
    const track = () => { y.current = window.scrollY }
    const byHand = () => { movedByHand.current = true }
    // `key` is fixed for this effect, so a routeKey change can't save the next key's position under this one.
    const key = storageKey(routeKey)
    const save = () => { if (!owed.current) sessionStorage.setItem(key, String(y.current)) }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') save()
    }

    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('wheel', byHand, { passive: true })
    window.addEventListener('touchmove', byHand, { passive: true })
    window.addEventListener('keydown', byHand)
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      save()
      window.removeEventListener('scroll', track)
      window.removeEventListener('wheel', byHand)
      window.removeEventListener('touchmove', byHand)
      window.removeEventListener('keydown', byHand)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [routeKey])

  useLayoutEffect(() => {
    if (!ready || !owed.current) return
    owed.current = false
    if (movedByHand.current) return
    window.scrollTo(0, Number(sessionStorage.getItem(storageKey(routeKey))))
    y.current = window.scrollY
  }, [routeKey, ready])
}
