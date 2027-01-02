// Server-side TMDB/OMDb lookups. The API keys live only here (process.env on
// Vercel, .env.local via the Vite dev plugin) — the browser never sees them.
//
// Framework-agnostic on purpose: each handler takes a query object and the
// keys, and returns { status, body, cacheControl }. The Vercel functions in
// api/ and the dev middleware in vite-plugins/lookups-api.ts are thin
// adapters around these, so dev and prod can't drift.
//
// Lives under api/_lib so Vercel doesn't deploy it as a function of its own.
import { toMovie, toCast, toRuntime, isRole, type TmdbCredit, type TmdbCast, type TmdbMovie } from '../../src/api/tmdbMap.js'
import { buildRecommendations, type ScoreLookup } from '../../src/data/recommendationEngine.js'
import type { ActorFilms } from '../../src/types.js'
import { tmdbFetch, UpstreamError } from './upstream.js'
import { resolveScores, type ScoreCache } from './ratings.js'
import { blend, scoreDataScores } from '../../src/data/scoreBlend.js'
import { fetchWithin, rtOnDemand, tmdbFilmInfo, ON_DEMAND_FETCH_MS, ON_DEMAND_MS, type FilmInfoLookup, type RtDeps, type RtStore } from './rottenTomatoes.js'

export type { ScoreCache } from './ratings.js'

export type LookupKeys = {
  tmdbToken?: string
  omdbKey?: string
}

export type LookupResult = {
  status: number
  body: unknown
  /** Set on success only, so the CDN never caches an error. */
  cacheControl?: string
  /** Work to finish once the answer is sent, so nobody waits for it. Never rejects. */
  after?: () => Promise<void>
}

type Query = Record<string, string | string[] | undefined>

/** A day at the CDN, then served stale for up to a week while it refreshes. */
export const SHARED_CACHE = 'public, s-maxage=86400, stale-while-revalidate=604800'

/** TMDB paths the app actually uses; anything else is refused so the proxy can't be used as an open relay. */
const TMDB_PATHS = [
  /^\/search\/movie$/,
  /^\/discover\/movie$/,
  /^\/movie\/\d+$/,
  /^\/movie\/\d+\/credits$/,
  /^\/movie\/\d+\/watch\/providers$/,
  /^\/person\/\d+$/,
  /^\/person\/\d+\/movie_credits$/,
]


export function isAllowedTmdbPath(path: string): boolean {
  return TMDB_PATHS.some((re) => re.test(path))
}

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const missingKey = (which: 'TMDB' | 'OMDb'): LookupResult =>
  ({ status: 503, body: { error: 'missing_key', which } })

/** `GET /api/tmdb/<tmdb path>?...params` → TMDB's JSON, unchanged. */
export async function handleTmdb(path: string, query: Query, keys: LookupKeys): Promise<LookupResult> {
  if (!isAllowedTmdbPath(path)) return { status: 400, body: { error: 'path_not_allowed' } }
  if (!keys.tmdbToken) return missingKey('TMDB')

  const params: Record<string, string> = {}
  for (const [k, v] of Object.entries(query)) {
    const value = one(v)
    if (value !== undefined) params[k] = value
  }

  try {
    return { status: 200, body: await tmdbFetch(keys.tmdbToken, path, params), cacheControl: SHARED_CACHE }
  } catch (err) {
    return { status: err instanceof UpstreamError ? err.status : 502, body: { error: 'tmdb_failed' } }
  }
}

/** Most films one `/api/omdb` batch may ask for. */
export const MAX_SCORE_BATCH = 25

/**
 * `GET /api/omdb?ids=1585,949` → `{ "1585": { critic, audience }, ... }`.
 *
 * Batched and cache-first: films already in the shared score cache cost no
 * OMDb request. A film missing from the answer could not be looked up right
 * now (OMDb quota or outage) — the client treats that as "unknown", never as
 * "no rating", and the nightly sync fills it in.
 */
export async function handleOmdb(query: Query, keys: LookupKeys, scoreCache?: ScoreCache): Promise<LookupResult> {
  const ids = [...new Set((one(query.ids) ?? '').split(',').map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0)
  if (ids.length === 0) return { status: 400, body: { error: 'missing_ids' } }
  if (ids.length > MAX_SCORE_BATCH) return { status: 400, body: { error: 'too_many_ids' } }
  if (!keys.omdbKey) return missingKey('OMDb')

  const { scores, pending } = await resolveScores(ids.map((tmdbId) => ({ tmdbId })), keys, scoreCache)
  const body: Record<string, unknown> = {}
  for (const [id, s] of scores) body[String(id)] = s
  // Only a complete answer may sit at the CDN; a partial one would hide the
  // missing films behind a day-long cache.
  return { status: 200, body, cacheControl: pending.length === 0 ? SHARED_CACHE : undefined }
}

/** What the Rotten Tomatoes site lookups need from outside; tests stand in for both. */
export type OnDemandDeps = { filmInfo?: FilmInfoLookup; fetch?: RtDeps['fetch'] }

/** The settings `/api/rt` and recommendations share for site lookups, with one deadline from now. */
function onDemandOptions(keys: LookupKeys, deps: OnDemandDeps) {
  return {
    // Without TMDB there are no titles to search with, so only the table answers.
    filmInfo: deps.filmInfo ?? (keys.tmdbToken ? tmdbFilmInfo(keys.tmdbToken) : undefined),
    deadline: Date.now() + ON_DEMAND_MS,
    fetch: deps.fetch ?? fetchWithin(ON_DEMAND_FETCH_MS),
  }
}

/**
 * `GET /api/rt?ids=1585,949` → `{ "1585": { tomatometer, popcornmeter, ... }, "949": null }`.
 *
 * Rotten Tomatoes scores for films on screen. The table answers what it can; films it has
 * never seen are looked up on the site right then, a few per request (`rtOnDemand`). null
 * means "no Rotten Tomatoes score"; a film left out has no answer yet, so ask again later.
 * Without the table (local dev) every film is left out.
 */
export async function handleRt(query: Query, keys: LookupKeys, store?: RtStore, deps: OnDemandDeps = {}): Promise<LookupResult> {
  const ids = [...new Set((one(query.ids) ?? '').split(',').map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0)
  if (ids.length === 0) return { status: 400, body: { error: 'missing_ids' } }
  if (ids.length > MAX_SCORE_BATCH) return { status: 400, body: { error: 'too_many_ids' } }
  if (!store) return { status: 200, body: {} }
  try {
    const answers = await rtOnDemand(store, ids, onDemandOptions(keys, deps))
    const body: Record<string, unknown> = {}
    for (const [id, scores] of answers) body[String(id)] = scores
    // Only a complete answer may sit at the CDN, as for /api/omdb.
    return { status: 200, body, cacheControl: answers.size === ids.length ? SHARED_CACHE : undefined }
  } catch (err) {
    console.error('rotten tomatoes: /api/rt failed', err instanceof Error ? err.message : err)
    return { status: 502, body: { error: 'rt_failed' } }
  }
}

/** Most films that missed a recommendation list looked up on Rotten Tomatoes's site once it is sent; the rest wait for the nightly run. */
export const RECOMMENDATION_RT_LOOKUPS = 5

/**
 * A list missing some films' Rotten Tomatoes scores (or a runtime or similar films, after a failed lookup) is cached
 * for an hour, not a day, so the answers found since (right after it was sent, or overnight) reach it soon.
 */
export const PARTIAL_LIST_CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400'

/** How many floor-passing films the shared list carries, so household exclusions still leave a full row. */
export const SHARED_LIST_SIZE = 40

/** TMDB pages of similar films (20 each) a short list may draw on. */
const SIMILAR_PAGES = ['1', '2']

/** Films looked up at once when the score table doesn't hold them: someone is waiting for the list. */
const RECOMMENDATION_SCORE_CONCURRENCY = 12

/**
 * `GET /api/recommendations?source=<tmdbId>` → the ranked, scored,
 * floor-passing list for that source film.
 *
 * Deliberately the same for every household: it excludes only the source
 * film, and the browser drops what its household has already watched. That
 * is what lets the CDN share one list per source film across everyone.
 */
export async function handleRecommendations(
  query: Query,
  keys: LookupKeys,
  scoreCache?: ScoreCache,
  rtStore?: Pick<RtStore, 'known' | 'save'>,
  rtDeps: OnDemandDeps = {},
): Promise<LookupResult> {
  const source = Number(one(query.source))
  if (!Number.isInteger(source) || source <= 0) return { status: 400, body: { error: 'bad_source' } }
  if (!keys.tmdbToken) return missingKey('TMDB')

  const token = keys.tmdbToken
  // OMDb's scores plus the Rotten Tomatoes ones in the table. Its site is only asked once the list
  // is sent (see `after`): those lookups took most of a new list's time. Without the table, or if it
  // fails, films go without Rotten Tomatoes.
  const unanswered: { id: number; overall: number }[] = []
  let complete = true
  const getScores: ScoreLookup = async (movies) => {
    const { scores } = await resolveScores(movies, keys, scoreCache, { concurrency: RECOMMENDATION_SCORE_CONCURRENCY })
    if (!rtStore) return scores
    try {
      const rt = await rtOnDemand(rtStore, movies.map((m) => m.tmdbId), {})
      for (const { tmdbId: id } of movies) {
        // A film with no Overall yet sorts last.
        if (!rt.has(id)) unanswered.push({ id, overall: blend(scoreDataScores(scores.get(id))).overall ?? -Infinity })
      }
      if (unanswered.length > 0) complete = false
      // null included: it says Rotten Tomatoes has no score, where a missing one says it hasn't answered.
      for (const [id, rtScores] of rt) scores.set(id, { ...scores.get(id), rt: rtScores })
    } catch (err) {
      complete = false
      console.error('rotten tomatoes: recommendations could not read scores', err instanceof Error ? err.message : err)
    }
    return scores
  }

  // The best films by what we know go first, as they're likeliest to make the next list.
  const lookUpLeftOut = (leftOut: typeof unanswered) => async () => {
    const ids = leftOut.sort((a, b) => b.overall - a.overall).map((f) => f.id)
    try {
      await rtOnDemand(rtStore!, ids, { ...onDemandOptions(keys, rtDeps), maxNew: RECOMMENDATION_RT_LOOKUPS })
    } catch (err) {
      console.error('rotten tomatoes: lookups after a recommendation list failed', err instanceof Error ? err.message : err)
    }
  }

  // The films each sampled actor played a part in, so the app can weigh them against the household's ratings.
  // Not household data, so the list stays cacheable for everyone.
  const actorFilms: ActorFilms = {}
  try {
    const items = await buildRecommendations(source, {
      getCredits: async (id) => toCast((await tmdbFetch<{ cast: TmdbCast[] }>(token, `/movie/${id}/credits`, {})).cast),
      getFilmography: async (id) => {
        // Concerts, documentaries and clip films share "cast" without anyone acting together.
        const films = (await tmdbFetch<{ cast: TmdbCredit[] }>(token, `/person/${id}/movie_credits`, {})).cast.filter(isRole).map(toMovie)
        actorFilms[String(id)] = films.map((m) => m.tmdbId)
        return films
      },
      getScores,
      getRuntime: async (id) => {
        try {
          return toRuntime(await tmdbFetch<{ runtime?: unknown }>(token, `/movie/${id}`, {}))
        } catch (err) {
          // The film stays, so a short may be on this list: don't keep it for a day.
          complete = false
          console.error('recommendations: could not read a runtime', id, err instanceof Error ? err.message : err)
          return null
        }
      },
      getSimilar: async (id) => {
        const pages = await Promise.all(SIMILAR_PAGES.map(async (page) => {
          try {
            return (await tmdbFetch<{ results: TmdbMovie[] }>(token, `/movie/${id}/recommendations`, { page })).results.map(toMovie)
          } catch (err) {
            // The rest of the list still goes out: just don't keep it for a day.
            complete = false
            console.error('recommendations: could not read similar films', id, err instanceof Error ? err.message : err)
            return []
          }
        }))
        return [...new Map(pages.flat().map((m) => [m.tmdbId, m])).values()]
      },
    }, { limit: SHARED_LIST_SIZE })
    // Films on the list are left to their cards, which ask /api/rt: two lookups at once could save over each other.
    const listed = new Set(items.map((m) => m.tmdbId))
    const leftOut = unanswered.filter((f) => !listed.has(f.id))
    return {
      status: 200,
      body: { items, actorFilms },
      cacheControl: complete ? SHARED_CACHE : PARTIAL_LIST_CACHE,
      ...(leftOut.length > 0 && { after: lookUpLeftOut(leftOut) }),
    }
  } catch (err) {
    return { status: err instanceof UpstreamError ? err.status : 502, body: { error: 'recommendations_failed' } }
  }
}
