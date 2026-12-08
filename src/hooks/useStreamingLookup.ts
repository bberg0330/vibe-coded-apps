import { useEffect, useState } from 'react'
import { getWatchProviders } from '../api/tmdb'
import type { ServiceKey, WatchlistEntry } from '../types'

/**
 * While `active`, looks up where each film streams. Null until the first round
 * of lookups has settled; then a map of the answers. A failed lookup leaves its
 * film out of the map (unknown). When films are added while open, the previous
 * answers stay up (the new film counts as unknown) until the fresh round lands,
 * so an open sheet never resets. Lookups are HTTP-cached.
 */
export function useStreamingLookup(entries: WatchlistEntry[], active: boolean): ReadonlyMap<number, ServiceKey[]> | null {
  const [facts, setFacts] = useState<Map<number, ServiceKey[]> | null>(null)
  const ids = entries.map((e) => e.movie.tmdbId)
  const key = ids.join(',')

  useEffect(() => {
    if (!active) { setFacts(null); return }
    let cancelled = false
    Promise.allSettled(ids.map((id) => getWatchProviders(id))).then((answers) => {
      if (cancelled) return
      const next = new Map<number, ServiceKey[]>()
      answers.forEach((a, i) => { if (a.status === 'fulfilled') next.set(ids[i], a.value.streaming) })
      setFacts(next)
    })
    return () => { cancelled = true }
    // Keyed on the ids, not the array identity, which changes every render.
  }, [key, active])

  return active ? facts : null
}
