import { PORTRAIT_PHONE, SIDEWAYS_PHONE, useMediaQuery } from './useMediaQuery'

/** A Mac or iPad, a phone held sideways, or one held upright. */
export type Layout = 'large' | 'sideways' | 'upright'

/** As many of the piano's white keys as stay wide enough for a finger. */
export const WHITE_KEYS: Record<Layout, number> = { large: 15, sideways: 10, upright: 8 }

export function useLayout(): Layout {
  const isUpright = useMediaQuery(PORTRAIT_PHONE)
  const isSideways = useMediaQuery(SIDEWAYS_PHONE)
  return isUpright ? 'upright' : isSideways ? 'sideways' : 'large'
}
