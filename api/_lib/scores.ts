// GET /api/scores: the browser's startup load of the shared score cache.
// Read-only: scores are written server-side by /api/omdb, /api/recommendations
// and the nightly sync, so a browser can never cache a failed lookup.
import type { LookupResult } from './lookups'
import type { supabaseScoreReader } from './scoreCache.js'

type ScoreReader = NonNullable<ReturnType<typeof supabaseScoreReader>>

export async function handleScores(reader: ScoreReader | undefined): Promise<LookupResult> {
  if (!reader) return { status: 503, body: { error: 'missing_score_cache' } }
  try {
    return { status: 200, body: await reader.all() }
  } catch (err) {
    console.error('score cache read failed', err instanceof Error ? err.message : err)
    return { status: 502, body: { error: 'score_cache_failed' } }
  }
}
