import { useEffect, useState } from 'react'
import { getWatchProviders } from '../api/tmdb'
import type { ServiceKey, WatchlistEntry } from '../types'

/**
 * While `active`, looks up where each film streams. Null until every lookup has
 * settled; then a map of the answers. A failed lookup leaves its film out of the
 * map (unknown). Lookups are HTTP-cached, so reopening costs nothing.
 */
export function useStreamingLookup(entries: WatchlistEntry[], active: boolean): ReadonlyMap<number, ServiceKey[]> | null {
  const [found, setFound] = useState<{ key: string; facts: Map<number, ServiceKey[]> } | null>(null)
  const ids = entries.map((e) => e.movie.tmdbId)
  const key = ids.join(',')

  useEffect(() => {
    if (!active) return
    let cancelled = false
    Promise.allSettled(ids.map((id) => getWatchProviders(id))).then((answers) => {
      if (cancelled) return
      const facts = new Map<number, ServiceKey[]>()
      answers.forEach((a, i) => { if (a.status === 'fulfilled') facts.set(ids[i], a.value.streaming) })
      setFound({ key, facts })
    })
    return () => { cancelled = true }
    // Keyed on the ids, not the array identity, which changes every render.
  }, [key, active])

  // A film added or removed since the last answer: wait for the fresh one,
  // except removals, which the stale answer still covers.
  if (!active || found === null) return null
  return ids.every((id) => found.key.split(',').includes(String(id))) ? found.facts : null
}
