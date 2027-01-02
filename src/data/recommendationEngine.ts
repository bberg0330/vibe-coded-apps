// The recommendation ranking, as a pure function of its data sources.
//
// No env, no fetch, no store: the lookups are passed in. The server
// (api/_lib/lookups.ts) runs it with real TMDB/OMDb calls; tests run it with
// fakes. Keep it that way — this file ships to both.
import type { Movie, CastMember } from '../types'
import type { RtScoreData, ScoreData } from './scores'
import { movieBlend } from './scoreBlend.js'

/**
 * A recommended film plus the source-film cast members who are also in it, in billing order (none: it is a similar film),
 * and its Rotten Tomatoes scores when the server has them (absent or null: none on record).
 */
export type RecommendationWithAttribution = Movie & { viaActors: CastMember[]; rt?: RtScoreData | null }

/** Whether a film is on the list for being like the source film, not for sharing its cast. */
export const isSimilarOnly = (movie: RecommendationWithAttribution) => movie.viaActors.length === 0

/** Scores for a batch of films, keyed by tmdbId, with `rt` where Rotten Tomatoes scores are on record. A film missing from the map has none. */
export type ScoreLookup = (movies: Movie[]) => Promise<Map<number, ScoreData>>

export type EngineDeps = {
  getCredits: (movieId: number) => Promise<CastMember[]>
  getFilmography: (personId: number) => Promise<Movie[]>
  getScores: ScoreLookup
  /** A film's length in minutes; null when TMDB doesn't know. */
  getRuntime: (movieId: number) => Promise<number | null>
  /** Films like this one, best match first. Only asked when the cast leaves the list short. */
  getSimilar: (movieId: number) => Promise<Movie[]>
}

export type EngineOptions = {
  /** How many floor-passing films to return. */
  limit: number
  /** Films to leave out besides the source film (e.g. already watched). */
  exclude?: Set<number>
  now?: Date
}

/** How many top-billed cast members to pull filmographies for. */
const CAST_SAMPLE_SIZE = 8

/** Most cast matches that ever get scores fetched before the quality floor is applied. */
const SCORED_POOL_SIZE = 72

/**
 * Scores are fetched this many candidates at a time, in rank order, stopping
 * once enough films have cleared the floor. Batches run one after another, so
 * a small batch spares the OMDb daily quota and a large one means fewer waits.
 */
const SCORE_BATCH_SIZE = 24

/** With this many films through, little-known and similar ones aren't worth a lookup: the row shows 20, and some of these will have been watched. */
const ENOUGH_FOR_A_ROW = 30

/** Minimum Overall score (0-100; see scoreBlend.ts) for a film to be recommended. */
export const SCORE_FLOOR = 70

/** Anything under this many minutes is a short (the Academy's line), not a movie night. */
const SHORT_UNDER_MINUTES = 40

/**
 * TMDB vote counts below this are too thin to stand in for a missing IMDb rating, or to back up an
 * IMDb rating that is a film's only score. Older films with fewer wait at the back of the pool.
 */
const MIN_TMDB_VOTES = 50

/**
 * Films sharing top-billed cast with the source film, best first.
 *
 * Films sharing more of those cast members come first. After them, each
 * actor's own films are taken in turns (billing order, most popular first),
 * so the row covers the cast rather than just the lead. Films with no
 * release year or a year still to come are dropped, as they can't be watched
 * tonight. Older films hardly anyone has voted for on TMDB go last, so they
 * only cost a score lookup when better-known ones leave the list short.
 *
 * Then a quality floor: the top candidates get their scores fetched (in
 * batches, stopping once there are enough), and only those whose Overall
 * score (critics' and audiences' blends of Tomatometer, Metacritic,
 * Popcornmeter and IMDb) reaches `SCORE_FLOOR` survive. When neither IMDb nor
 * the Popcornmeter has a score, TMDB's own vote average stands in for the
 * audience (if enough people voted); missing scores use whatever is present;
 * with none, the film is dropped. So is a film whose only score is IMDb's when
 * hardly anyone has voted for it on TMDB, and so are shorts. Returned items carry their scores.
 *
 * When the cast leaves the list short, similar films top it up, under the same
 * rules and after every cast match.
 */
export async function buildRecommendations(
  sourceId: number,
  deps: EngineDeps,
  { limit, exclude = new Set(), now = new Date() }: EngineOptions,
): Promise<RecommendationWithAttribution[]> {
  const cast = await deps.getCredits(sourceId)
  const topCast = cast.slice(0, CAST_SAMPLE_SIZE)

  const filmographies = await Promise.all(topCast.map((actor) => deps.getFilmography(actor.tmdbId)))

  const thisYear = now.getFullYear()
  const isOffered = (m: Movie) =>
    m.tmdbId !== sourceId && !exclude.has(m.tmdbId) && m.year !== null && m.year <= thisYear

  // Actors are visited in billing order, so viaActors[0] is the best-billed.
  const candidates = new Map<number, RecommendationWithAttribution>()
  topCast.forEach((actor, i) => {
    for (const movie of filmographies[i]) {
      if (!isOffered(movie)) continue
      const existing = candidates.get(movie.tmdbId)
      if (existing) {
        if (!existing.viaActors.some((a) => a.tmdbId === actor.tmdbId)) existing.viaActors.push(actor)
      } else {
        candidates.set(movie.tmdbId, { ...movie, viaActors: [actor] })
      }
    }
  })

  // Films sharing several of the source film's cast come first, most shared
  // (then best billed, then most popular) first.
  const shared = [...candidates.values()]
    .filter((m) => m.viaActors.length > 1)
    .sort((a, b) =>
      b.viaActors.length - a.viaActors.length
      || topCast.indexOf(a.viaActors[0]) - topCast.indexOf(b.viaActors[0])
      || b.popularity - a.popularity)

  // Then each actor's own films, taken in turns in billing order, each
  // actor's most popular first. Ranking every film on one scale let the lead
  // (best billed, usually the longest filmography) fill the whole row.
  const byActor = topCast.map((actor) => [...candidates.values()]
    .filter((m) => m.viaActors.length === 1 && m.viaActors[0].tmdbId === actor.tmdbId)
    .sort((a, b) => b.popularity - a.popularity))
  const interleaved: RecommendationWithAttribution[] = []
  for (let round = 0; byActor.some((films) => round < films.length); round++) {
    for (const films of byActor) if (round < films.length) interleaved.push(films[round])
  }

  const ranked = [...shared, ...interleaved]
  const isLittleKnown = (m: Movie) => !hasEnoughVotes(m) && !isRecent(m, thisYear)
  const pool = [...ranked.filter((m) => !isLittleKnown(m)), ...ranked.filter(isLittleKnown)].slice(0, SCORED_POOL_SIZE)

  const items: RecommendationWithAttribution[] = []
  for (let i = 0; i < pool.length && items.length < limit; i += SCORE_BATCH_SIZE) {
    if (items.length >= ENOUGH_FOR_A_ROW && isLittleKnown(pool[i])) break
    items.push(...await passingFilms(pool.slice(i, i + SCORE_BATCH_SIZE), deps, thisYear))
  }

  const enough = Math.min(limit, ENOUGH_FOR_A_ROW)
  if (items.length >= enough) return items.slice(0, limit)

  const scored = new Set(pool.map((m) => m.tmdbId))
  const similar = (await deps.getSimilar(sourceId))
    .filter((m) => isOffered(m) && !scored.has(m.tmdbId))
    // One that shares an actor after all, but ranked too low to be scored above, keeps its credit.
    .map((m) => candidates.get(m.tmdbId) ?? { ...m, viaActors: [] })
  for (let i = 0; i < similar.length && items.length < enough; i += SCORE_BATCH_SIZE) {
    items.push(...await passingFilms(similar.slice(i, i + SCORE_BATCH_SIZE), deps, thisYear))
  }
  return items.slice(0, limit)
}

/** The films of a batch that clear the floor and aren't obscure or shorts, in order, with their scores. */
async function passingFilms(batch: RecommendationWithAttribution[], deps: EngineDeps, thisYear: number): Promise<RecommendationWithAttribution[]> {
  // A failed lookup counts as "no OMDb scores" for the batch, not as a failed list.
  const scores = await deps.getScores(batch).catch(() => new Map<number, ScoreData>())
  const passing = batch.flatMap((candidate) => {
    const found = scores.get(candidate.tmdbId) ?? {}
    const movie = withScores(candidate, found)
    return clearsFloor(movie) && !isObscure(movie, found, thisYear) ? [movie] : []
  })
  const shorts = await Promise.all(passing.map((m) => isShort(m, deps.getRuntime)))
  return passing.filter((_, n) => !shorts[n])
}

/**
 * Fills `tomatometer`/`popcornmeter` (Metacritic and IMDb×10) and `rt`. With no audience
 * score from IMDb or the Popcornmeter, TMDB's vote average stands in as the IMDb one.
 */
function withScores(movie: RecommendationWithAttribution, scores: ScoreData): RecommendationWithAttribution {
  const rt = scores.rt ?? movie.rt ?? null
  const imdb = scores.audience ?? movie.popcornmeter
  const tmdbAudience = imdb === null && rt?.popcornmeter == null && hasEnoughVotes(movie) && movie.voteAverage
    ? Math.round(movie.voteAverage * 10)
    : null
  return {
    ...movie,
    tomatometer: scores.critic ?? movie.tomatometer,
    popcornmeter: imdb ?? tmdbAudience,
    rt,
  }
}

function clearsFloor(movie: RecommendationWithAttribution): boolean {
  const overall = overallScore(movie)
  return overall !== null && overall >= SCORE_FLOOR
}

/** Whether enough people voted on TMDB for its numbers to mean something. */
const hasEnoughVotes = (movie: Movie) => (movie.voteCount ?? 0) >= MIN_TMDB_VOTES

/** Whether a film came out this year or last, so its votes and reviews are still coming in. */
const isRecent = (movie: Movie, thisYear: number) => movie.year !== null && movie.year >= thisYear - 1

/**
 * Whether an IMDb rating is a film's only score and hardly anyone has heard of it, going by TMDB's
 * votes (IMDb's arrive with no count). When Rotten Tomatoes hasn't answered (`rt` absent, not null),
 * a recent film gets the benefit of the doubt.
 */
function isObscure(movie: RecommendationWithAttribution, scores: ScoreData, thisYear: number): boolean {
  if (scores.rt || movie.tomatometer !== null || hasEnoughVotes(movie)) return false
  return scores.rt === null || !isRecent(movie, thisYear)
}

/** Whether a film is a short. Critics rarely score those, so only a film without a critics' score costs a lookup. An unknown length counts as a feature. */
async function isShort(movie: RecommendationWithAttribution, getRuntime: EngineDeps['getRuntime']): Promise<boolean> {
  if (movie.tomatometer !== null || movie.rt?.tomatometer != null) return false
  const minutes = await getRuntime(movie.tmdbId).catch(() => null)
  return minutes !== null && minutes < SHORT_UNDER_MINUTES
}

/** A recommendation's Overall score from all four sources it carries; null with none. */
export function overallScore(movie: RecommendationWithAttribution): number | null {
  return movieBlend(movie, movie.rt).overall
}
