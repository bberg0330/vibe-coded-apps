// Pure rules for Pick for us: which Watchlist films are in the draw, and which comes next.
import type { ServiceKey, WatchlistEntry } from '../types.js'

export type RuntimeFilter = 'any' | 'under2h' | 'under90'

export const RUNTIME_FILTERS: { id: RuntimeFilter; label: string; maxMin: number | null }[] = [
  { id: 'any', label: 'Any', maxMin: null },
  { id: 'under2h', label: 'Under 2h', maxMin: 120 },
  { id: 'under90', label: 'Under 90m', maxMin: 90 },
]

/**
 * The films in the draw: those added by whoever's turn it is, or the whole
 * list when there is no turn yet or they added nothing. `owner` says which.
 */
export function pickPool(watchlist: WatchlistEntry[], turn: string | null): { films: WatchlistEntry[]; owner: string | null } {
  const theirs = turn === null ? [] : watchlist.filter((e) => e.profileId === turn)
  return theirs.length > 0 ? { films: theirs, owner: turn } : { films: watchlist, owner: null }
}

/**
 * Films you can stream tonight: on at least one switched-on service, or in a
 * shared Plex library (`onPlex`). A film whose lookup failed (absent from
 * `streaming`) is left out unless Plex has it: if we can't confirm it, don't pick it.
 */
export function streamableOnly(
  films: WatchlistEntry[], streaming: ReadonlyMap<number, ServiceKey[]>, enabled: ServiceKey[],
  onPlex: ReadonlySet<number> = new Set(),
): WatchlistEntry[] {
  return films.filter((e) => onPlex.has(e.movie.tmdbId) || (streaming.get(e.movie.tmdbId)?.some((k) => enabled.includes(k)) ?? false))
}

function runtimeFilter(id: RuntimeFilter) {
  return RUNTIME_FILTERS.find((f) => f.id === id) ?? RUNTIME_FILTERS[0]
}

/** Films that fit the length filter. An unknown runtime always fits. */
export function fitsRuntime(films: WatchlistEntry[], filter: RuntimeFilter): WatchlistEntry[] {
  const max = runtimeFilter(filter).maxMin
  if (max === null) return films
  return films.filter((e) => e.runtimeMin == null || e.runtimeMin < max)
}

export function includesFilm(films: WatchlistEntry[], entry: WatchlistEntry | null): boolean {
  return entry !== null && films.some((e) => e.movie.tmdbId === entry.movie.tmdbId)
}

/**
 * The next film at random, skipping any already `shown` until every film has
 * been shown once; then the cycle starts again (avoiding an immediate repeat
 * when there is a choice). `weightOf` (tasteWeights.ts) makes some films likelier:
 * a film's chance is its weight over the pool's total. Null when there is nothing to pick.
 */
export function nextPick(
  films: WatchlistEntry[], shown: number[], random: () => number = Math.random,
  weightOf?: (entry: WatchlistEntry) => number,
): WatchlistEntry | null {
  if (films.length === 0) return null
  let pool = films.filter((e) => !shown.includes(e.movie.tmdbId))
  if (pool.length === 0) {
    const last = shown[shown.length - 1]
    pool = films.length > 1 ? films.filter((e) => e.movie.tmdbId !== last) : films
  }
  if (!weightOf) return pool[Math.floor(random() * pool.length)] ?? pool[0]
  const weights = pool.map(weightOf)
  let target = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) {
    target -= weights[i]
    if (target < 0) return pool[i]
  }
  return pool[pool.length - 1]
}

/** "2h 50m" / "1h" / "45m". */
export function formatRuntime(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`
}
