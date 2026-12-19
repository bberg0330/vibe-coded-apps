// How the household's ratings and the films' scores reorder the shared
// recommendation list. Pure: no store, no fetch, so it is easy to test.
import { overallScore, SCORE_FLOOR, type RecommendationWithAttribution } from './recommendationEngine'
import type { ActorFilms, Rating, WatchEntry } from '../types'

/** Points per rating when it counts towards a film's actors. "Didn't watch" counts nothing. */
const RATING_POINTS: Record<Exclude<Rating, 'notWatched'>, number> = { love: 2, up: 1, down: -2 }
/** Each source-film cast member a recommendation shares. */
const SHARED_ACTOR_POINTS = 1
/** Points for every 10 score points above the floor. */
const SCORE_POINTS_PER_10 = 0.5
/** Ratings can move a film a few places, never the whole row. */
const MAX_RATING_POINTS = 3

/** Each film's ratings by profile: the latest real rating across its viewings ("Didn't watch" never counts). */
export type HouseholdRatings = Map<number, Record<string, Rating>>

/** One pass over every viewing, oldest dated first, so later ratings win. Seen before (undated) counts as oldest. */
export function householdRatings(watches: WatchEntry[]): HouseholdRatings {
  const time = (w: WatchEntry) => (w.watchedAt === null ? -Infinity : Date.parse(w.watchedAt))
  const out: HouseholdRatings = new Map()
  for (const w of [...watches].sort((a, b) => time(a) - time(b))) {
    const film = out.get(w.movie.tmdbId) ?? {}
    for (const [profile, rating] of Object.entries(w.ratings ?? {})) if (rating !== 'notWatched') film[profile] = rating
    out.set(w.movie.tmdbId, film)
  }
  return out
}

/** Both profiles' rating points for one film: ❤️ +2, 👍 +1, 👎 −2 each, equally weighted. */
function filmPoints(ratings: Record<string, Rating> | undefined): number {
  return Object.values(ratings ?? {}).reduce((sum, r) => sum + (r === 'notWatched' ? 0 : RATING_POINTS[r]), 0)
}

/**
 * A recommendation's ranking points: shared cast, score above the floor, and
 * the household's ratings of its actors' other films. Each rated film counts
 * once, and the source film (which every shared actor is in) doesn't count.
 */
export function rankingPoints(
  movie: RecommendationWithAttribution,
  actorFilms: ActorFilms,
  ratings: HouseholdRatings,
  sourceId?: number,
): number {
  const overall = overallScore(movie)
  const scorePoints = overall === null ? 0 : (Math.max(0, overall - SCORE_FLOOR) / 10) * SCORE_POINTS_PER_10
  const films = new Set(movie.viaActors.flatMap((actor) => actorFilms[String(actor.tmdbId)] ?? []))
  films.delete(movie.tmdbId)
  if (sourceId !== undefined) films.delete(sourceId)
  let ratingPoints = 0
  for (const film of films) ratingPoints += filmPoints(ratings.get(film))
  ratingPoints = Math.max(-MAX_RATING_POINTS, Math.min(MAX_RATING_POINTS, ratingPoints))
  return movie.viaActors.length * SHARED_ACTOR_POINTS + scorePoints + ratingPoints
}

/** Highest points first; ties keep the server's order. */
export function rankForHousehold(
  items: RecommendationWithAttribution[],
  actorFilms: ActorFilms,
  ratings: HouseholdRatings,
  sourceId?: number,
): RecommendationWithAttribution[] {
  return items
    .map((movie, serverRank) => ({ movie, serverRank, points: rankingPoints(movie, actorFilms, ratings, sourceId) }))
    .sort((a, b) => b.points - a.points || a.serverRank - b.serverRank)
    .map(({ movie }) => movie)
}

/** `actorFilms` from our own API, checked: anything malformed counts as no actor data. */
export function parseActorFilms(value: unknown): ActorFilms {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const out: ActorFilms = {}
  for (const [actor, films] of Object.entries(value)) {
    if (Array.isArray(films)) out[actor] = films.filter((f): f is number => Number.isInteger(f))
  }
  return out
}

/**
 * The film to recommend from: `defaultSource` (the latest film), unless this profile gave it 👎; then
 * their most recent ❤️ film, then 👍, then the most recent film they didn't 👎.
 * `watches` is newest first.
 */
export function chooseSource(
  defaultSource: WatchEntry['movie'] | null,
  watches: WatchEntry[],
  ratings: HouseholdRatings,
  profileId: string,
): WatchEntry['movie'] | null {
  if (!defaultSource) return null
  const myRating = (tmdbId: number) => ratings.get(tmdbId)?.[profileId]
  if (myRating(defaultSource.tmdbId) !== 'down') return defaultSource
  return watches.find((w) => myRating(w.movie.tmdbId) === 'love')?.movie
    ?? watches.find((w) => myRating(w.movie.tmdbId) === 'up')?.movie
    ?? watches.find((w) => myRating(w.movie.tmdbId) !== 'down')?.movie
    ?? defaultSource
}
