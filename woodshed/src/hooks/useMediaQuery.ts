import { useCallback, useSyncExternalStore } from 'react'

/** A phone held upright, as in the CSS. */
export const PORTRAIT_PHONE = '(orientation: portrait) and (max-width: 600px)'

/** A phone held sideways, as in the CSS. */
export const SIDEWAYS_PHONE = '(orientation: landscape) and (max-height: 500px)'
/** A mouse or trackpad, which a computer's keyboard comes with. */
export const PRECISE_POINTER = '(hover: hover) and (pointer: fine)'

/** Whether a CSS media query matches now, such as which way up a phone is held. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
