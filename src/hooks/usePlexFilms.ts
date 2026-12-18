import { useEffect, useState } from 'react'
import { getPlex } from '../api/plex'
import type { PlexFilm, WatchlistEntry } from '../types'

const NONE: ReadonlyMap<number, PlexFilm> = new Map()
/** The server answers at most this many ids per request. */
const BATCH = 500
/** How long an answer is reused, so scrolling back or revisiting a screen doesn't ask again. */
const CACHE_MS = 5 * 60_000

/** tmdbId → its Plex film (or null: not on Plex), and when that was learned. */
const cache = new Map<number, { film: PlexFilm | null; at: number }>()

/**
 * Forgets every cached answer. Plex settings call it on sign-in, disconnect and
 * undo, so answers from before don't hide or keep badges for minutes after.
 */
export function clearPlexCache() { cache.clear() }

function cached(ids: number[], now: number): ReadonlyMap<number, PlexFilm> {
  const out = new Map<number, PlexFilm>()
  for (const id of ids) {
    const hit = cache.get(id)
    if (hit && now - hit.at < CACHE_MS && hit.film) out.set(id, hit.film)
  }
  return out
}

/**
 * Which of these films are in a Plex library shared with the household. Empty
 * while loading, when Plex isn't connected, or when the lookup fails: Plex
 * only ever adds a badge, so an unknown answer just shows none. Answers are
 * reused for a few minutes, and only ids not yet known are asked for.
 */
export function usePlexIds(ids: number[], active = true): ReadonlyMap<number, PlexFilm> {
  const key = [...new Set(ids)].join(',')
  const [films, setFilms] = useState<ReadonlyMap<number, PlexFilm>>(() => (key ? cached(key.split(',').map(Number), Date.now()) : NONE))

  useEffect(() => {
    if (!active || !key) { setFilms(NONE); return }
    let cancelled = false
    const wanted = key.split(',').map(Number)
    const now = Date.now()
    setFilms(cached(wanted, now))
    const missing = wanted.filter((id) => { const hit = cache.get(id); return !hit || now - hit.at >= CACHE_MS })
    if (missing.length === 0) return
    const batches: number[][] = []
    for (let i = 0; i < missing.length; i += BATCH) batches.push(missing.slice(i, i + BATCH))
    Promise.all(batches.map((b) => getPlex(b)))
      .then((answers) => {
        const at = Date.now()
        batches.forEach((b, i) => { for (const id of b) cache.set(id, { film: answers[i].films.get(id) ?? null, at }) })
        if (!cancelled) setFilms(cached(wanted, at))
      })
      .catch(() => { /* Keep whatever was cached: no badge beats an error. */ })
    return () => { cancelled = true }
    // Keyed on the ids, not the array identity, which changes every render.
  }, [key, active])

  return active ? films : NONE
}

/** `usePlexIds` for Watchlist entries. */
export function usePlexFilms(entries: WatchlistEntry[], active = true): ReadonlyMap<number, PlexFilm> {
  return usePlexIds(entries.map((e) => e.movie.tmdbId), active)
}
