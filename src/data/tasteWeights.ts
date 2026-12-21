// Taste for Pick for us: how much each genre has pleased this household, as odds for the draw.
//
// Pure: the ratings come from the history and the genres from `genresFor`.
import type { Rating, WatchEntry, WatchlistEntry } from '../types.js'

/** Rated watches (a rating other than "didn't watch it") the household needs before taste counts. */
export const MIN_RATED = 20

/** The weight range a film's odds can move within: never ruled out, never more than twice as likely. */
export const MIN_WEIGHT = 0.5
export const MAX_WEIGHT = 2

/** Ratings as points. "Didn't watch it" says nothing about the film. */
const POINTS: Record<Rating, number | null> = { love: 2, up: 1, down: -1, notWatched: null }

/** Pretend each genre has this many neutral ratings already, so one film can't swing it. */
const PRIOR = 3

/**
 * Each genre's score: a profile's average rating for films of that genre (shrunk toward 0
 * for thin evidence), then averaged over the profiles that have rated that genre. Null while
 * the household has fewer than MIN_RATED rated watches. A film counts under each of its genres;
 * a film whose genres aren't known yet counts for nothing.
 */
export function genreAffinity(
  history: WatchEntry[], profileIds: string[], genresFor: (tmdbId: number) => string[] | undefined,
): Map<string, number> | null {
  let rated = 0
  // profile -> genre -> [points, ratings]
  const tally = new Map<string, Map<string, [number, number]>>()
  for (const watch of history) {
    const ratings = watch.ratings ?? {}
    let ratedHere = false
    for (const id of profileIds) {
      const points = ratings[id] ? POINTS[ratings[id]] : null
      if (points === null || points === undefined) continue
      ratedHere = true
      for (const genre of genresFor(watch.movie.tmdbId) ?? []) {
        const byGenre = tally.get(id) ?? new Map<string, [number, number]>()
        const [sum, n] = byGenre.get(genre) ?? [0, 0]
        byGenre.set(genre, [sum + points, n + 1])
        tally.set(id, byGenre)
      }
    }
    if (ratedHere) rated++
  }
  if (rated < MIN_RATED) return null

  const perGenre = new Map<string, number[]>()
  for (const byGenre of tally.values()) {
    for (const [genre, [sum, n]] of byGenre) perGenre.set(genre, [...(perGenre.get(genre) ?? []), sum / (n + PRIOR)])
  }
  return new Map([...perGenre].map(([genre, scores]) => [genre, scores.reduce((a, b) => a + b, 0) / scores.length]))
}

/** A film's weight in the draw: 1 plus the average score of its genres, kept within MIN_WEIGHT..MAX_WEIGHT. */
export function tasteWeight(genres: string[] | undefined, affinity: ReadonlyMap<string, number>): number {
  const known = (genres ?? []).filter((g) => affinity.has(g))
  if (known.length === 0) return 1
  const mean = known.reduce((sum, g) => sum + affinity.get(g)!, 0) / known.length
  return Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, 1 + mean))
}

/** The weight function for the Watchlist, or undefined (a plain random draw) while taste isn't known yet. */
export function tasteWeightOf(
  history: WatchEntry[], profileIds: string[], genresFor: (tmdbId: number) => string[] | undefined,
): ((entry: WatchlistEntry) => number) | undefined {
  const affinity = genreAffinity(history, profileIds, genresFor)
  return affinity ? (entry) => tasteWeight(genresFor(entry.movie.tmdbId), affinity) : undefined
}
