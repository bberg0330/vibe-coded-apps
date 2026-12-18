import { useEffect, useState } from 'react'
import { getPlex } from '../api/plex'
import type { PlexFilm, WatchlistEntry } from '../types'

const NONE: ReadonlyMap<number, PlexFilm> = new Map()

/**
 * Which of these films are in a Plex library shared with the household. Empty
 * while loading, when Plex isn't connected, or when the lookup fails: Plex
 * only ever adds a badge, so an unknown answer just shows none.
 */
export function usePlexFilms(entries: WatchlistEntry[], active = true): ReadonlyMap<number, PlexFilm> {
  const [films, setFilms] = useState<ReadonlyMap<number, PlexFilm>>(NONE)
  const key = entries.map((e) => e.movie.tmdbId).join(',')

  useEffect(() => {
    if (!active || !key) { setFilms(NONE); return }
    let cancelled = false
    getPlex(key.split(',').map(Number))
      .then((r) => { if (!cancelled) setFilms(r.films) })
      .catch(() => { if (!cancelled) setFilms(NONE) })
    return () => { cancelled = true }
    // Keyed on the ids, not the array identity, which changes every render.
  }, [key, active])

  return active ? films : NONE
}
