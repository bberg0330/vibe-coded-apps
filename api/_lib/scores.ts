// GET /api/scores: the browser's startup load of the shared score cache.
// Read-only: scores are written server-side by /api/omdb, /api/recommendations
// and the nightly sync, so a browser can never cache a failed lookup.
import type { LookupResult } from './lookups'
import type { supabaseScoreReader } from './scoreCache.js'

/**
 * Browser-only caching: this route sits behind the household session, so a shared (CDN) cache must
 * never answer it. A launch within a minute reuses the last answer; a later one gets the old answer
 * at once while the browser fetches a fresh one for next time.
 */
export const SCORES_CACHE = 'private, max-age=60, stale-while-revalidate=3600'

type ScoreReader = NonNullable<ReturnType<typeof supabaseScoreReader>>

export async function handleScores(reader: ScoreReader | undefined): Promise<LookupResult> {
  if (!reader) return { status: 503, body: { error: 'missing_score_cache' } }
  try {
    return { status: 200, body: await reader.all(), cacheControl: SCORES_CACHE }
  } catch (err) {
    console.error('score cache read failed', err instanceof Error ? err.message : err)
    return { status: 502, body: { error: 'score_cache_failed' } }
  }
}
