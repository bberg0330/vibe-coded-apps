// Watch again: films the household loved a while ago and could happily see again.
//
// Pure: works from the history alone. Streaming and Plex are applied by the caller.
import type { Rating, WatchEntry, WatchlistEntry } from '../types.js'

/** A film's latest viewing must be at least this old to be suggested again. */
export const MIN_AGE_DAYS = 365
/** Most films the sheet lists. */
export const MAX_FILMS = 5

export type WatchAgainFilm = {
  movie: WatchEntry['movie']
  /** ISO date of the latest viewing. */
  lastWatchedAt: string
  /** Everyone who rated it said ❤️ (otherwise at least one ❤️ and the rest 👍). */
  allLoved: boolean
}

const DAY = 86_400_000
const liked = (r: Rating) => r === 'up' || r === 'love'

/**
 * Films whose latest dated viewing is at least a year old and was liked by everyone who rated it,
 * with at least one ❤️. "Didn't watch it" is no opinion, and a film without a date ("Seen before")
 * is left out. Films that everyone loved come first, then the longest ago.
 */
export function watchAgainFilms(history: WatchEntry[], now: number = Date.now()): WatchAgainFilm[] {
  const latest = new Map<number, WatchEntry & { watchedAt: string }>()
  for (const e of history) {
    if (e.watchedAt === null) continue
    const seen = latest.get(e.movie.tmdbId)
    if (!seen || Date.parse(e.watchedAt) > Date.parse(seen.watchedAt)) latest.set(e.movie.tmdbId, e as WatchEntry & { watchedAt: string })
  }
  const films: WatchAgainFilm[] = []
  for (const e of latest.values()) {
    if (now - Date.parse(e.watchedAt) < MIN_AGE_DAYS * DAY) continue
    const opinions = Object.values(e.ratings ?? {}).filter((r) => r !== 'notWatched')
    if (opinions.length === 0 || !opinions.every(liked) || !opinions.includes('love')) continue
    films.push({ movie: e.movie, lastWatchedAt: e.watchedAt, allLoved: opinions.every((r) => r === 'love') })
  }
  return films.sort((a, b) => Number(b.allLoved) - Number(a.allLoved) || Date.parse(a.lastWatchedAt) - Date.parse(b.lastWatchedAt))
}

/** "14 months ago" up to two years, then "3 years ago". */
export function watchedAgo(iso: string, now: number = Date.now()): string {
  const months = Math.floor((now - Date.parse(iso)) / (30.4375 * DAY))
  if (months < 24) return `${Math.max(months, 12)} months ago`
  return `${Math.floor(months / 12)} years ago`
}

/** The films as Watchlist-shaped entries, so the streaming and Plex lookups can take them. */
export function asLookupEntries(films: WatchAgainFilm[]): WatchlistEntry[] {
  return films.map((f) => ({ addedAt: f.lastWatchedAt, profileId: '', movie: f.movie }))
}
