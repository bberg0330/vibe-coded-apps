import { getMovieGenres, getWatchProviders } from '../api/tmdb'
import type { WatchlistEntry } from '../types'

/** Lookups in flight at once: few enough that the app's own requests aren't crowded out. */
export const PREFETCH_BATCH = 4

/** Wait this long for browser idle time before starting anyway (where there is no idle callback, or it never comes). */
const IDLE_FALLBACK_MS = 2000

type Lookups = {
  providers: (tmdbId: number) => Promise<unknown>
  genres: (tmdbId: number) => Promise<unknown>
}

/** True on a device that is offline or has asked to save data: nothing should be fetched ahead of need. */
function holdsBack(): boolean {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  return nav.onLine === false || nav.connection?.saveData === true
}

/**
 * Warms the where-to-watch and genre lookups for every Watchlist film, newest added first, a few
 * at a time, so the Watchlist, Pick for us and Swipe together find the answers already in memory.
 * It goes through the same remembered calls those screens use, so nothing new is stored, a failed
 * lookup is skipped (and never remembered) and the screens look up whatever is missing. Starts
 * when the browser is idle; returns a function that stops it.
 */
export function prefetchWatchlistFacts(
  entries: WatchlistEntry[],
  lookups: Lookups = { providers: getWatchProviders, genres: getMovieGenres },
  batchSize: number = PREFETCH_BATCH,
): () => void {
  let stopped = false
  const ids = [...entries].sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt)).map((e) => e.movie.tmdbId)

  const run = async () => {
    if (holdsBack()) return
    for (let i = 0; i < ids.length && !stopped; i += batchSize) {
      await Promise.allSettled(ids.slice(i, i + batchSize).flatMap((id) => [lookups.providers(id), lookups.genres(id)]))
    }
  }

  let cancelIdle: () => void
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(() => { void run() }, { timeout: IDLE_FALLBACK_MS * 2 })
    cancelIdle = () => cancelIdleCallback(handle)
  } else {
    const handle = setTimeout(() => { void run() }, IDLE_FALLBACK_MS)
    cancelIdle = () => clearTimeout(handle)
  }
  return () => { stopped = true; cancelIdle() }
}
