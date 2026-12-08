import type { WatchEntry, WatchlistEntry } from '../types'

/** How old a Watchlist film must be before the prune card asks about it. */
export const STALE_MONTHS = 6

/**
 * Films on the (shared) Watchlist that are already in history, dated or
 * Seen before. ✓ takes a film off the list as it logs it, so these are
 * films logged another way or before that rule existed.
 */
export function watchedOnWatchlist(watchlist: WatchlistEntry[], history: WatchEntry[]): WatchlistEntry[] {
  const seen = new Set(history.map((e) => e.movie.tmdbId))
  return watchlist.filter((e) => seen.has(e.movie.tmdbId))
}

/** The cutoff: `STALE_MONTHS` calendar months before `now`. */
export function staleCutoff(now: Date): number {
  const d = new Date(now)
  d.setMonth(d.getMonth() - STALE_MONTHS)
  return d.getTime()
}

/** Films saved over six months ago and not yet watched, oldest first. */
export function staleOnWatchlist(watchlist: WatchlistEntry[], history: WatchEntry[], now: Date): WatchlistEntry[] {
  const watched = new Set(watchedOnWatchlist(watchlist, history).map((e) => e.movie.tmdbId))
  const cutoff = staleCutoff(now)
  return watchlist
    .filter((e) => !watched.has(e.movie.tmdbId) && Date.parse(e.addedAt) < cutoff)
    .sort((a, b) => Date.parse(a.addedAt) - Date.parse(b.addedAt))
}

/** "Saved Mar 2026". */
export function savedMonth(addedAt: string): string {
  return `Saved ${new Date(addedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`
}

export const filmCount = (n: number): string => (n === 1 ? '1 film' : `${n} films`)
