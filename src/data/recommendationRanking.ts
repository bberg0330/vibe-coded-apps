// How the household's ratings and the films' scores reorder the shared
// recommendation list. Pure: no store, no fetch, so it is easy to test.
import { isSimilarOnly, overallScore, SCORE_FLOOR, type RecommendationWithAttribution } from './recommendationEngine'
import type { ActorFilms, CastMember, Rating, WatchEntry } from '../types'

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

/** Films sharing an actor first, then similar ones; in each, highest points first. Ties keep the server's order. */
export function rankForHousehold(
  items: RecommendationWithAttribution[],
  actorFilms: ActorFilms,
  ratings: HouseholdRatings,
  sourceId?: number,
): RecommendationWithAttribution[] {
  return items
    .map((movie, serverRank) => ({ movie, serverRank, points: rankingPoints(movie, actorFilms, ratings, sourceId), similar: isSimilarOnly(movie) }))
    .sort((a, b) => Number(a.similar) - Number(b.similar) || b.points - a.points || a.serverRank - b.serverRank)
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

/** "with A", "with A & B", "with A, B & 1 more" — kept short for a caption of at most two lines. */
export function castReason(actors: CastMember[]): string | null {
  const names = actors.map((a) => a.name)
  if (names.length === 0) return null
  if (names.length === 1) return `with ${names[0]}`
  if (names.length === 2) return `with ${names[0]} & ${names[1]}`
  return `with ${names[0]}, ${names[1]} & ${names.length - 2} more`
}

/** Film titles longer than this are cut so a caption that goes on to name an actor fits within two lines. */
const TITLE_LIMIT = 10
const TITLE_KEPT = 9

/** "Lost in Translation" → "Lost in T…"; short titles are left alone. */
function shortTitle(title: string): string {
  return title.length <= TITLE_LIMIT ? title : `${title.slice(0, TITLE_KEPT).trimEnd()}…`
}

type Profile = { id: string; name: string }

/**
 * The best "we loved their other film" line for a recommendation, or null.
 *
 * Looks at the household's rated films with the recommendation's actors
 * (never the film itself or the source film). A film counts when someone gave
 * it ❤️ or 👍 and nobody gave it 👎. Preference: every profile liked it
 * ("We loved …"), then the active profile ("Brian loved …"), then another
 * profile; ❤️ beats 👍; then the most recently watched (`titles` is newest first).
 */
export function tasteReason(
  movie: RecommendationWithAttribution,
  actorFilms: ActorFilms,
  ratings: HouseholdRatings,
  titles: Map<number, string>,
  profiles: Profile[],
  activeProfileId: string,
  sourceId?: number,
): string | null {
  const recency = [...titles.keys()]
  let best: { score: number; filmId: number; who: string } | null = null
  for (const actor of movie.viaActors) {
    for (const filmId of actorFilms[String(actor.tmdbId)] ?? []) {
      if (filmId === movie.tmdbId || filmId === sourceId) continue
      const rated = ratings.get(filmId)
      const title = titles.get(filmId)
      if (!rated || !title) continue
      const values = profiles.map((p) => rated[p.id])
      if (values.some((r) => r === 'down')) continue
      const liked = profiles.filter((p) => rated[p.id] === 'love' || rated[p.id] === 'up')
      if (liked.length === 0) continue
      const everyone = liked.length === profiles.length && profiles.length > 1
      const active = liked.find((p) => p.id === activeProfileId)
      const who = everyone ? 'We' : (active ?? liked[0]).name
      const tier = everyone ? 2 : active ? 1 : 0
      const loves = liked.filter((p) => rated[p.id] === 'love').length
      const score = tier * 1000 + loves * 100 - recency.indexOf(filmId) / 1000
      if (!best || score > best.score) best = { score, filmId, who }
    }
  }
  if (!best) return null
  const actor = movie.viaActors.find((a) => (actorFilms[String(a.tmdbId)] ?? []).includes(best!.filmId))
  const title = titles.get(best.filmId)
  return actor && title ? `${best.who} loved ${shortTitle(title)} with ${actor.name}` : null
}

/** One caption for a recommendation: household taste, else shared cast, else the film it is similar to. */
export function whyThisOne(
  movie: RecommendationWithAttribution,
  actorFilms: ActorFilms,
  ratings: HouseholdRatings,
  titles: Map<number, string>,
  profiles: Profile[],
  activeProfileId: string,
  source: { tmdbId: number; title: string },
): string {
  return tasteReason(movie, actorFilms, ratings, titles, profiles, activeProfileId, source.tmdbId)
    ?? castReason(movie.viaActors)
    ?? `Similar to ${shortTitle(source.title)}`
}
