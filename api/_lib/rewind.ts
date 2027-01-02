// Rewind: each year's top films (REWIND_SIZE), saved once the year's ratings are in,
// with the next ones (up to REWIND_CONTENDERS) kept so Rotten Tomatoes can be looked up for them.
// See docs/superpowers/specs/2026-11-24-rewind-design.md and
// docs/superpowers/specs/2026-11-25-rewind-ranking-design.md.
import { tmdbFetch } from './upstream.js'
import { BACKFILL_END_YEAR, RANKING_MIN_VOTES, type BackfillCursor, type FilmRef } from './ratings.js'
import type { RewindFilm } from '../../src/types'
import type { ScoreData } from '../../src/data/scores'
import type { RtCounts } from './rottenTomatoes.js'
import { blend, calibrated, mean, scoreDataScores } from '../../src/data/scoreBlend.js'

/**
 * Films need this many TMDB votes to be ranked, in every year. The backfill
 * rates from 50, so every year it has passed has OMDb answers for all of them;
 * the sync rates this year's films at the same floor.
 */
export const REWIND_MIN_VOTES = RANKING_MIN_VOTES
/** Shorter than this and it isn't a feature film (shorts, making-ofs). */
export const REWIND_MIN_RUNTIME = 60
/** Films per year. */
export const REWIND_SIZE = 100
/**
 * How far down a year's ranking Rotten Tomatoes is looked up: a film just outside the top
 * 100 can climb into it once its scores are known. A past year re-ranks once all of these
 * have an answer, then stays as it is.
 */
export const REWIND_CONTENDERS = 300
/**
 * Bump when the ranking changes: saved years from an older version are rebuilt
 * by the nightly run, and keep being served until their replacement is saved.
 */
export const REWIND_RANKING_VERSION = 9
/** The current year's list is rebuilt this often, since new films keep arriving. */
export const REFRESH_CURRENT_AFTER_DAYS = 7
/**
 * Past years checked per night, newest first. A year takes about a second, so this
 * many fit in the time the run gives Rewind; its deadline stops a slow night early, and the rest wait for the next.
 */
export const YEARS_PER_RUN = 30
/** TMDB's discover endpoint serves at most this many pages per query. */
const TMDB_MAX_PAGE = 500
const DAY = 24 * 60 * 60 * 1000

export type { RewindFilm }

/**
 * A saved year: when it should be rebuilt (null: never), which ranking made it, and, until
 * its top REWIND_CONTENDERS all had a Rotten Tomatoes answer when it was ranked, their ids.
 */
export type SavedYear = { refreshAfter: Date | null; version: number; unsettledIds?: number[] }

/** What a save writes besides the top films: the next ones, and whether Rotten Tomatoes had answered for all of them. */
export type SavedExtras = { contenders: RewindFilm[]; rtSettled: boolean }

/**
 * What the store knows about a film's scores: OMDb's answer, Rotten Tomatoes' scores (`rt`), and
 * the counts behind them (`rtCounts`, server-side only) and the page's path, where Rotten Tomatoes has a page.
 */
export type RewindScore = ScoreData & { rtCounts?: RtCounts | null; rtPath?: string | null }

/** Saved lists (Supabase on Vercel) and the "has this film been rated" check. */
export type RewindStore = {
  /** Years with a saved list. */
  saved(): Promise<Map<number, SavedYear>>
  /** Saves a year's list, stamped with REWIND_RANKING_VERSION. */
  save(year: number, films: RewindFilm[], computedAt: Date, refreshAfter: Date | null, extras: SavedExtras): Promise<void>
  /**
   * The films among these with a definitive OMDb answer (a score, or "no
   * rating", which is an entry with both scores empty), with what it said,
   * plus `rt` where Rotten Tomatoes scores are on record. Only the OMDb answer
   * makes a film count as rated: Rotten Tomatoes alone never does.
   */
  scores(tmdbIds: number[]): Promise<Map<number, RewindScore>>
  /**
   * Asks the nightly sync to rate these films (they become due next run).
   * Films already on record are left as they are.
   */
  queue(films: FilmRef[]): Promise<void>
  /** The films among these that Rotten Tomatoes has answered for: a page found, or none. */
  rtAnswered(tmdbIds: number[]): Promise<Set<number>>
}

// The blend that picks a year's pool (the films whose Rotten Tomatoes scores get looked up, and
// the only ones that can reach its list): how good people say it is (audience), how good
// critics say it is, and how many people have seen it (reach). Weights and the
// shrinkage came from scoring variants against Letterboxd's, IMDb's, Rolling
// Stone's and Rotten Tomatoes' 2025 lists (spec: 2026-11-25-rewind-ranking-design.md).
const AUDIENCE_WEIGHT = 0.6
const CRITIC_WEIGHT = 0.2
const REACH_WEIGHT = 0.2
/** The critic weight is full once this share of a year's films has a critic score, and ramps down to nothing as it falls. */
const CRITIC_FULL_COVERAGE = 0.25
/** A film with few votes is pulled towards this audience score (0-100)... */
const PRIOR_AUDIENCE = 66
/** ...as if it had this many more votes at that score. */
const PRIOR_VOTES = 200
/** Votes at which reach is full marks. */
const REACH_FULL_VOTES = 20000

// A year's list is ordered by Rotten Tomatoes alone: the numbers the rows show. Each score is
// pulled toward a typical one by how few people stand behind it, so 100% from 8 reviews doesn't
// outrank 93% from 400. The typical scores are the averages of the films in a year's pool
// (measured 2026-12-20 over the stored pages); the weights are how many reviews or ratings it
// takes to count for as much as that typical score.
const RT_TYPICAL = { tomatometer: 84, popcornmeter: 81 }
/** Critic reviews of weight carried by the typical Tomatometer. */
const RT_CRITIC_WEIGHT = 25
/** Verified audience ratings of weight carried by the typical Popcornmeter. The page only says "50+", "250+"... so counts are floors. */
const RT_AUDIENCE_WEIGHT = 100
/** What a Popcornmeter with no count stands for: below its lowest band the page only says "Fewer than 50 Ratings" (a page not read for counts yet is taken the same way). */
const RT_FEW_RATINGS = 25

/** A score pulled toward a typical one, which carries the weight of `weight` people. */
const shrunk = (score: number, count: number, typical: number, weight: number) => (count * score + weight * typical) / (count + weight)

/**
 * A film's Rotten Tomatoes score, 0-100: the average of its Tomatometer and Popcornmeter (or the
 * Tomatometer alone), each shrunk toward a typical score by its count. Null with no Tomatometer,
 * however well audiences rate it, which is what keeps a film critics haven't scored out of a year's list.
 */
export function rtScore(score: RewindScore | undefined): number | null {
  const { tomatometer = null, popcornmeter = null } = score?.rt ?? {}
  if (tomatometer === null) return null
  // No count means we have none for the page (say, not read for one yet): nothing is known to back the score, so it is taken at the typical one.
  const critics = shrunk(tomatometer, score?.rtCounts?.criticReviews ?? 0, RT_TYPICAL.tomatometer, RT_CRITIC_WEIGHT)
  if (popcornmeter === null) return critics
  return mean([critics, shrunk(popcornmeter, score?.rtCounts?.audienceRatings ?? RT_FEW_RATINGS, RT_TYPICAL.popcornmeter, RT_AUDIENCE_WEIGHT)])
}

/**
 * The films of a pool that have a critic score on Rotten Tomatoes, best first (ties go to the film more
 * people have voted on, then the lower id). Films without one aren't in the list at all, and
 * two films on the same Rotten Tomatoes page (a duplicate TMDB entry) are one: the better placed stays.
 */
export function rankByRottenTomatoes(films: RewindFilm[], scores: Map<number, RewindScore>): RewindFilm[] {
  const seen = new Set<string>()
  return films
    .flatMap((film) => { const score = rtScore(scores.get(film.tmdbId)); return score === null ? [] : [{ film, score }] })
    .sort((a, b) => b.score - a.score || b.film.voteCount - a.film.voteCount || a.film.tmdbId - b.film.tmdbId)
    .filter(({ film }) => {
      const path = scores.get(film.tmdbId)?.rtPath
      if (!path) return true
      if (seen.has(path)) return false
      seen.add(path)
      return true
    })
    .map((r) => r.film)
}

/** The critics blend: the Tomatometer and Metacritic, averaged over whichever a film has; null with neither. */
const criticsOf = (score: ScoreData | undefined) => blend(scoreDataScores(score)).critics

/**
 * The critic weight for one year's films. The critic score is the critics blend
 * (Tomatometer and Metacritic); many films have neither, and where only a few
 * do the critic term is noise, so it fades out with coverage: full weight at
 * CRITIC_FULL_COVERAGE or more, none when no film has a score.
 */
export function criticWeightFor(films: RewindFilm[], scores: Map<number, ScoreData>): number {
  if (films.length === 0) return 0
  const scored = films.filter((f) => criticsOf(scores.get(f.tmdbId)) !== null).length
  return CRITIC_WEIGHT * Math.min(1, scored / films.length / CRITIC_FULL_COVERAGE)
}

/**
 * The three weights at a given critic weight. What the critic term gives up
 * goes to audience and reach in their usual 3:1 proportion, so they always sum
 * to 1.
 */
function weightsFor(criticWeight: number) {
  const freed = CRITIC_WEIGHT - criticWeight
  const share = (weight: number) => weight + (freed * weight) / (AUDIENCE_WEIGHT + REACH_WEIGHT)
  return { audience: share(AUDIENCE_WEIGHT), critic: criticWeight, reach: share(REACH_WEIGHT) }
}

/**
 * A film's blended score, 0-100. Audience here is a flat average of TMDB's
 * rating, IMDb's and the Popcornmeter on IMDb's scale (whichever it has), shrunk towards a
 * typical score when votes are few; unlike the app's Audience blend it counts
 * TMDB, whose vote count drives the shrinkage. Critic is the critics blend
 * (Tomatometer and Metacritic); a missing one counts as the audience score, so
 * it neither helps nor hurts the film. See criticWeightFor for the critic
 * weight a year uses; the default is the full weight.
 */
export function rewindScore(film: RewindFilm, score?: ScoreData, criticWeight = CRITIC_WEIGHT): number {
  const votes = Math.max(film.voteCount, 0)
  const tmdb = film.voteAverage * 10
  const { imdb, popcornmeter } = calibrated(scoreDataScores(score))
  const raw = mean([tmdb, imdb, popcornmeter]) ?? tmdb
  const audience = (votes * raw + PRIOR_VOTES * PRIOR_AUDIENCE) / (votes + PRIOR_VOTES)
  const critic = criticsOf(score) ?? audience
  const reach = 100 * Math.min(Math.log10(Math.max(votes, 1)) / Math.log10(REACH_FULL_VOTES), 1)
  const weights = weightsFor(criticWeight)
  return weights.audience * audience + weights.critic * critic + weights.reach * reach
}

/** Best first. Ties go to the film more people have voted on, then the lower id, so the order is stable. */
export function rankFilms(films: RewindFilm[], scores: Map<number, ScoreData>): RewindFilm[] {
  const criticWeight = criticWeightFor(films, scores)
  return films
    .map((film) => ({ film, score: rewindScore(film, scores.get(film.tmdbId), criticWeight) }))
    .sort((a, b) => b.score - a.score || b.film.voteCount - a.film.voteCount || a.film.tmdbId - b.film.tmdbId)
    .map((r) => r.film)
}

type DiscoverPage = {
  page: number
  total_pages: number
  results: {
    id: number; title: string; poster_path?: string | null; release_date?: string
    vote_average?: number; vote_count?: number; popularity?: number
  }[]
}

/**
 * Every feature film from `year` (TMDB's primary release date, so a film that
 * premiered at a festival counts for that year) with enough votes to rank, in
 * no useful order. Most-voted first only keeps the paging stable.
 */
export async function yearFilms(token: string, year: number): Promise<RewindFilm[]> {
  const films: RewindFilm[] = []
  for (let page = 1; page <= TMDB_MAX_PAGE; page++) {
    const data = await tmdbFetch<DiscoverPage>(token, '/discover/movie', {
      primary_release_year: String(year),
      sort_by: 'vote_count.desc',
      'vote_count.gte': String(REWIND_MIN_VOTES),
      'with_runtime.gte': String(REWIND_MIN_RUNTIME),
      include_adult: 'false',
      page: String(page),
    })
    films.push(...data.results.map((r) => ({
      tmdbId: r.id,
      title: r.title,
      posterPath: r.poster_path ?? null,
      releaseDate: r.release_date || null,
      voteAverage: r.vote_average ?? 0,
      voteCount: r.vote_count ?? 0,
      popularity: r.popularity ?? 0,
    })))
    if (page >= data.total_pages) break
  }
  return films
}

/** A year's feature films, best first. `scores` are what OMDb said, for the films it has answered. */
export async function rankedFilms(token: string, year: number, scores: Map<number, ScoreData> = new Map()): Promise<RewindFilm[]> {
  return rankFilms(await yearFilms(token, year), scores)
}

/**
 * Years worth looking at tonight, newest first: the current year when it has
 * no list, its week is up, or it was ranked by an older version; then past
 * years the backfill has already passed (it rates a year's most-voted films
 * first, so a year it hasn't reached can't be ready) that have no list or an
 * out-of-date one. An out-of-date list keeps being served until the new one is
 * saved, so rebuilding never flips a year back to "unlocks soon".
 */
export function yearsToCheck(saved: Map<number, SavedYear>, cursor: BackfillCursor | null, now: Date): number[] {
  const current = now.getUTCFullYear()
  const years: number[] = []
  const stale = (s: SavedYear | undefined) => !s || s.version < REWIND_RANKING_VERSION
  const thisYear = saved.get(current)
  if (stale(thisYear) || (thisYear?.refreshAfter && thisYear.refreshAfter <= now)) years.push(current)
  // A null cursor means the backfill has finished every year.
  const reached = cursor ? cursor.year + 1 : BACKFILL_END_YEAR
  for (let y = current - 1; y >= reached && years.length < YEARS_PER_RUN + 1; y--) {
    if (stale(saved.get(y))) years.push(y)
  }
  return years
}

/**
 * Nightly, after the rating sync: saves the top REWIND_SIZE for every year that is
 * ready, i.e. all of its films with REWIND_MIN_VOTES+ votes have been checked
 * by OMDb, ranked by the blend of what those answers said. Uses TMDB only,
 * none of the OMDb budget. A year that isn't ready queues its unrated films
 * for the sync and is tried again tomorrow: the backfill can miss a few films
 * (it pages a year by popularity over several nights, and popularity moves),
 * and without this a year would wait for them forever.
 */
export async function refreshRewind(
  token: string,
  store: RewindStore,
  opts: { cursor: BackfillCursor | null; now?: Date; deadline?: number },
) {
  const now = opts.now ?? new Date()
  const saved = await store.saved()
  const summary = { saved: [] as number[], notReady: [] as { year: number; unchecked: number }[], outOfTime: [] as number[] }

  const settling = new Set(await yearsReadyToSettle(store, saved, now))

  const rebuild = async (year: number) => {
    const films = await yearFilms(token, year)
    const scores = await store.scores(films.map((f) => f.tmdbId))
    const unrated = films.filter((f) => !scores.has(f.tmdbId))
    // A year with no rankable films is saved as an empty list (the grid hides
    // it) so it stops taking one of tonight's slots.
    if (unrated.length > 0) {
      // Best effort: a failed queue only delays the year, so log it and carry
      // on with the other years (and the rest of the nightly run).
      await store.queue(unrated.map((f) => ({ tmdbId: f.tmdbId, year })))
        .catch((err) => console.error('rewind: could not queue unrated films', year, err))
      summary.notReady.push({ year, unchecked: unrated.length })
      return
    }
    // A rebuild that finds nothing (say TMDB has no runtimes for a new year yet)
    // must not wipe out a list we already have; try again tomorrow.
    if (films.length === 0 && saved.has(year)) {
      summary.notReady.push({ year, unchecked: 0 })
      return
    }
    const current = year === now.getUTCFullYear()
    const refreshAfter = current ? new Date(now.getTime() + REFRESH_CURRENT_AFTER_DAYS * DAY) : null
    // The blend picks the pool whose Rotten Tomatoes scores get looked up; the list is the pool's films
    // that have a critic score, in Rotten Tomatoes order. Films without one wait in the pool (and are still looked up).
    const pool = rankFilms(films, scores).slice(0, REWIND_CONTENDERS)
    const listed = rankByRottenTomatoes(pool, scores).slice(0, REWIND_SIZE)
    const inList = new Set(listed.map((f) => f.tmdbId))
    const waiting = pool.filter((f) => !inList.has(f.tmdbId))
    // Don't swap a list we have for an empty one: Rotten Tomatoes may just not have answered yet.
    if (listed.length === 0 && films.length > 0 && saved.has(year)) {
      summary.notReady.push({ year, unchecked: 0 })
      return
    }
    // The current year re-ranks weekly anyway. A past year is settled once Rotten Tomatoes has
    // answered (and its counts are read) for its whole pool of REWIND_CONTENDERS, and until then re-ranks when it has: once,
    // even if the new ranking lifts a film it hasn't answered for into the top.
    const rtSettled = !current && (settling.has(year) || await allAnswered(store, pool.map((f) => f.tmdbId)).catch((err) => {
      // Only delays the re-rank: the year is saved as unsettled and checked again tomorrow.
      console.error('rewind: could not check Rotten Tomatoes answers', year, err instanceof Error ? err.message : err)
      return false
    }))
    await store.save(year, listed, now, refreshAfter, { contenders: waiting, rtSettled })
    summary.saved.push(year)
  }

  for (const year of [...yearsToCheck(saved, opts.cursor, now), ...settling]) {
    if (opts.deadline !== undefined && Date.now() > opts.deadline) {
      summary.outOfTime.push(year)
      continue
    }
    try {
      await rebuild(year)
    } catch (err) {
      // Its old list keeps being served and tomorrow tries again; the other years, and the rest of the nightly run, go on.
      console.error('rewind: could not rebuild year', year, err instanceof Error ? err.message : err)
    }
  }
  return summary
}

/** Has Rotten Tomatoes answered for every one of these films? */
async function allAnswered(store: RewindStore, ids: number[]): Promise<boolean> {
  const answered = await store.rtAnswered(ids)
  return ids.every((id) => answered.has(id))
}

/**
 * Past years, newest first, whose top REWIND_CONTENDERS were missing Rotten Tomatoes answers
 * when they were ranked and now have them all: each re-ranks once with the new scores.
 * Years being rebuilt anyway (an older ranking) wait for that. At most YEARS_PER_RUN a night;
 * a failed check only delays them, so it is logged and the night goes on.
 */
export async function yearsReadyToSettle(store: RewindStore, saved: Map<number, SavedYear>, now: Date): Promise<number[]> {
  const years: number[] = []
  const waiting = [...saved]
    .filter(([year, s]) => year < now.getUTCFullYear() && s.version >= REWIND_RANKING_VERSION && s.unsettledIds?.length)
    .sort(([a], [b]) => b - a)
  for (const [year, s] of waiting) {
    if (years.length >= YEARS_PER_RUN) break
    try {
      if (await allAnswered(store, s.unsettledIds!)) years.push(year)
    } catch (err) {
      console.error('rewind: could not check Rotten Tomatoes answers', year, err instanceof Error ? err.message : err)
      break
    }
  }
  return years
}

/** Read side of the saved lists, for /api/rewind. */
export type RewindReader = {
  /**
   * Every saved year with at least one film, newest first, with its films'
   * ids and the ids of films that were in its list before a rebuild (so a
   * watched film that drops out still counts towards progress).
   */
  years(): Promise<{ year: number; ids: number[]; formerIds: number[] }[]>
  /** A year's saved list (possibly empty), or null if it isn't ready yet. */
  year(year: number): Promise<{ films: RewindFilm[]; formerIds: number[] } | null>
}

type Result = { status: number; body: unknown; cacheControl?: string }

/**
 * GET /api/rewind            → { years: [{ year, ids }] }
 * GET /api/rewind?year=2019  → { year, films } or 404 { locked: true }
 *
 * With no saved lists (local dev, no Supabase) it ranks this year and the
 * five before it live from TMDB instead, so the screens work without the
 * nightly sync.
 */
export async function handleRewind(
  query: Record<string, unknown>, token: string | undefined, reader: RewindReader | undefined, now = new Date(),
): Promise<Result> {
  const raw = query.year
  const year = raw === undefined ? null : Number(raw)
  if (year !== null && !(Number.isInteger(year) && year >= 1900 && year <= now.getUTCFullYear())) {
    return { status: 400, body: { error: 'Bad year' } }
  }
  const cache = 'private, max-age=300'
  try {
    if (reader) {
      if (year === null) return { status: 200, body: { years: await reader.years() }, cacheControl: cache }
      const saved = await reader.year(year)
      return saved ? { status: 200, body: { year, ...saved }, cacheControl: cache } : { status: 404, body: { locked: true } }
    }
    if (!token) return { status: 503, body: { error: 'TMDB not configured' } }
    const current = now.getUTCFullYear()
    if (year === null) {
      const years = await Promise.all(Array.from({ length: 6 }, async (_, i) => ({
        year: current - i, ids: (await rankedFilms(token, current - i)).slice(0, REWIND_SIZE).map((f) => f.tmdbId), formerIds: [],
      })))
      return { status: 200, body: { years: years.filter((y) => y.ids.length > 0) } }
    }
    if (year < current - 5) return { status: 404, body: { locked: true } }
    return { status: 200, body: { year, films: (await rankedFilms(token, year)).slice(0, REWIND_SIZE), formerIds: [] } }
  } catch (err) {
    console.error('rewind: request failed', year, err)
    return { status: 502, body: { error: 'Rewind lookup failed' } }
  }
}
