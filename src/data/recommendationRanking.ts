// How the household's ratings and the films' scores reorder the shared
// recommendation list. Pure: no store, no fetch, so it is easy to test.
import { averageScore, SCORE_FLOOR, type RecommendationWithAttribution } from './recommendationEngine'
import { carriedRatings } from './ratings'
import type { Rating, WatchEntry } from '../types'

/** Points per rating when it counts towards a film's actors. "Didn't watch" counts nothing. */
export const RATING_POINTS: Record<Exclude<Rating, 'notWatched'>, number> = { love: 2, up: 1, down: -2 }
/** Each source-film cast member a recommendation shares. */
const SHARED_ACTOR_POINTS = 1
/** Points for every 10 score points above the floor. */
const SCORE_POINTS_PER_10 = 0.5
/** Ratings can move a film a few places, never the whole row. */
const MAX_RATING_POINTS = 3

/** Each film's ratings by profile (latest real rating across its viewings). */
export function householdRatings(watches: WatchEntry[]): Map<number, Record<string, Rating>> {
  const out = new Map<number, Record<string, Rating>>()
  for (const w of watches) if (!out.has(w.movie.tmdbId)) out.set(w.movie.tmdbId, carriedRatings(watches, w.movie.tmdbId))
  return out
}

/** Both profiles' rating points for one film: ❤️ +2, 👍 +1, 👎 −2 each, equally weighted. */
function filmPoints(ratings: Record<string, Rating> | undefined): number {
  return Object.values(ratings ?? {}).reduce((sum, r) => sum + (r === 'notWatched' ? 0 : RATING_POINTS[r]), 0)
}

/** A recommendation's ranking points: shared cast, score above the floor, and its actors' rated films. */
export function rankingPoints(
  movie: RecommendationWithAttribution,
  actorFilms: Record<string, number[]>,
  ratings: Map<number, Record<string, Rating>>,
): number {
  const avg = averageScore(movie)
  const scorePoints = avg === null ? 0 : (Math.max(0, avg - SCORE_FLOOR) / 10) * SCORE_POINTS_PER_10
  let ratingPoints = 0
  for (const actor of movie.viaActors) {
    for (const film of actorFilms[String(actor.tmdbId)] ?? []) {
      if (film !== movie.tmdbId) ratingPoints += filmPoints(ratings.get(film))
    }
  }
  ratingPoints = Math.max(-MAX_RATING_POINTS, Math.min(MAX_RATING_POINTS, ratingPoints))
  return movie.viaActors.length * SHARED_ACTOR_POINTS + scorePoints + ratingPoints
}

/** Highest points first; ties keep the server's order. */
export function rankForHousehold(
  items: RecommendationWithAttribution[],
  actorFilms: Record<string, number[]>,
  watches: WatchEntry[],
): RecommendationWithAttribution[] {
  const ratings = householdRatings(watches)
  return items
    .map((m, i) => ({ m, i, points: rankingPoints(m, actorFilms, ratings) }))
    .sort((a, b) => b.points - a.points || a.i - b.i)
    .map((x) => x.m)
}

/**
 * The film to recommend from: `latest`, unless this profile gave it 👎; then
 * their most recent ❤️ film, then 👍, then the most recent film they didn't 👎.
 * `watches` is newest first.
 */
export function chooseSource(
  latest: WatchEntry['movie'] | null,
  watches: WatchEntry[],
  profileId: string,
): WatchEntry['movie'] | null {
  if (!latest) return null
  const ratings = householdRatings(watches)
  const mine = (tmdbId: number) => ratings.get(tmdbId)?.[profileId]
  if (mine(latest.tmdbId) !== 'down') return latest
  return watches.find((w) => mine(w.movie.tmdbId) === 'love')?.movie
    ?? watches.find((w) => mine(w.movie.tmdbId) === 'up')?.movie
    ?? watches.find((w) => mine(w.movie.tmdbId) !== 'down')?.movie
    ?? latest
}
