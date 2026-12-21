// Pure rules for Swipe together: which Watchlist films make the deck, and which both people liked.
import type { WatchlistEntry } from '../types.js'

/** Most films in one deck: enough to find a match, few enough to finish in a minute. */
export const DECK_SIZE = 10

/** Fewest films worth swiping: with one there is nothing to choose between. */
export const MIN_DECK = 2

/**
 * The deck: `films` (already filtered like Pick for us) best score first, at most `size`.
 * `scoreOf` is a film's overall score; a film with none sorts last. Ties keep the order given.
 */
export function buildDeck(
  films: WatchlistEntry[], scoreOf: (entry: WatchlistEntry) => number | null, size: number = DECK_SIZE,
): WatchlistEntry[] {
  const scored = films.map((entry) => ({ entry, score: scoreOf(entry) }))
  const ranked = [...scored].sort((a, b) =>
    a.score === null || b.score === null ? (a.score === b.score ? 0 : a.score === null ? 1 : -1) : b.score - a.score)
  return ranked.slice(0, size).map((s) => s.entry)
}

/** The deck films every person liked, in deck order. `likes` holds each person's liked tmdbIds. */
export function matchesOf(deck: WatchlistEntry[], likes: ReadonlyArray<ReadonlySet<number>>): WatchlistEntry[] {
  return deck.filter((e) => likes.every((liked) => liked.has(e.movie.tmdbId)))
}
