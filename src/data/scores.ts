import { apiFetch } from './session'

/** Rotten Tomatoes' own numbers for a film (api/_lib/rottenTomatoes.ts); each is null when the page has none. */
export type RtScoreData = {
  tomatometer: number | null
  popcornmeter: number | null
  /** Rotten Tomatoes' own POSITIVE / NEGATIVE call, which picks the fresh/rotten and positive/spilled marks. */
  criticsSentiment: 'POSITIVE' | 'NEGATIVE' | null
  audienceSentiment: 'POSITIVE' | 'NEGATIVE' | null
  certifiedFresh: boolean
  verifiedHot: boolean
}

export type ScoreData = {
  critic?: number | null
  audience?: number | null
  /**
   * Rotten Tomatoes scores, from the startup load or /api/rt. null means "no Rotten Tomatoes
   * score" (no page, or a page with neither); an absent key means "never asked".
   */
  rt?: RtScoreData | null
}

export type ScoreMap = Record<string, ScoreData>

/**
 * What the shared cache can actually hold. Entries written before the
 * { critic, audience } shape existed are still in there: a bare number
 * (the critic score, once Rotten Tomatoes) or a bare null meaning "no critic score".
 */
export type StoredScore = ScoreData | number | null
export type StoredScoreMap = Record<string, StoredScore>

const ENDPOINT = '/api/scores'

let cache: StoredScoreMap = {}

/** The startup load in flight or finished; null before it starts (and in tests that never start it). */
let loading: Promise<void> | null = null

export function resetScoresForTests(next: StoredScoreMap = {}): void {
  cache = next
  loading = null
}

/** The whole cache, for the offline snapshot. */
export function exportScores(): StoredScoreMap {
  return cache
}

/** Puts back scores saved on this device. Anything already loaded this session wins. */
export function restoreScores(saved: StoredScoreMap): void {
  if (saved && typeof saved === 'object') cache = { ...saved, ...cache }
}

/**
 * Resolves once the startup load has finished (loaded or failed), or at once when none was started.
 * Anything about to ask the server for a film the cache lacks waits on this first: while the
 * load is in flight, "not in the cache" only means "not here yet".
 */
export function whenScoresLoaded(): Promise<void> {
  return loading ?? Promise.resolve()
}

/**
 * Loads the shared cache once at startup. Never rejects: a missing score
 * cache costs a few OMDb requests, and must not stop the app from booting.
 */
export function loadScores(): Promise<void> {
  loading = readShared()
  return loading
}

async function readShared(): Promise<void> {
  try {
    const res = await apiFetch(ENDPOINT)
    if (!res.ok) return
    const parsed = (await res.json()) as StoredScoreMap
    if (parsed && typeof parsed === 'object') cache = parsed
  } catch {
    // Leave the cache empty; scores will simply be re-fetched.
  }
}

/**
 * Returns cached score data, or undefined if never looked up.
 *
 * Legacy entries are widened to ScoreData here so no caller has to know the
 * cache ever held anything else. This matters: a bare null used to flow out
 * of here untouched and crash `getTomatometer` on `.critic`.
 */
export function getCachedScores(tmdbId: number): ScoreData | undefined {
  const key = String(tmdbId)
  if (!(key in cache)) return undefined
  return widen(cache[key])
}

/**
 * Legacy entries leave `audience` ABSENT, not null — the two mean different
 * things and the difference is load-bearing. `audience: null` says "looked it
 * up, OMDb has none"; an absent key says "never looked". Widening a legacy
 * critic-only entry to `audience: null` would make it look complete, and
 * getRottenTomatoesScores would return it as a cache hit forever — so the
 * audience half of every film cached by the old version could never be
 * filled in. That is a real bug this function used to cause.
 */
function widen(entry: StoredScore): ScoreData {
  if (entry === null) return { critic: null }
  if (typeof entry === 'number') return { critic: entry }
  return entry
}

/**
 * Records scores the server just looked up, so this session doesn't ask
 * again. Memory only: the server already wrote them to the shared cache.
 */
export function rememberScores(tmdbId: number, scores: ScoreData): void {
  const key = String(tmdbId)
  // An OMDb lookup knows nothing about Rotten Tomatoes: keep any answer already held, null included.
  if ('rt' in scores || !(key in cache)) { cache[key] = scores; return }
  const held = widen(cache[key])
  cache[key] = 'rt' in held ? { ...scores, rt: held.rt } : scores
}

/** Records a Rotten Tomatoes answer from /api/rt (scores, or null for none), keeping the OMDb half. */
export function rememberRt(tmdbId: number, rt: RtScoreData | null): void {
  const key = String(tmdbId)
  cache[key] = key in cache ? { ...widen(cache[key]), rt } : { rt }
}

/** Has this session an answer about the film's Rotten Tomatoes scores, even "none"? */
export function hasRtAnswer(tmdbId: number): boolean {
  const hit = getCachedScores(tmdbId)
  return hit !== undefined && 'rt' in hit
}

/**
 * Rotten Tomatoes scores for a film, or null if we have none (not asked yet, no page,
 * or a page with neither score). Cards show these and nothing else: no fallback
 * to Metacritic or IMDb, which would put a different source under the same emoji.
 */
export function getRtScores(tmdbId: number): RtScoreData | null {
  const rt = getCachedScores(tmdbId)?.rt
  return rt && (rt.tomatometer !== null || rt.popcornmeter !== null) ? rt : null
}
