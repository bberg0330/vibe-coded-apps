import { useEffect, useState } from 'react'
import { ensureRtScores } from '../api/rt'
import { getRottenTomatoesScores } from '../api/omdb'
import { getCachedScores, getRtScores, hasRtAnswer } from '../data/scores'
import type { RtScoreData, ScoreData } from '../data/scores'

/**
 * A film's Rotten Tomatoes scores, or null when it has none (or no answer yet).
 * A film the startup load had no answer for is asked about once (/api/rt, which may
 * look it up on the spot), and the component re-renders when the answer comes back.
 */
export function useRtScores(tmdbId: number): RtScoreData | null {
  const [, answered] = useState(0)
  useEffect(() => {
    if (hasRtAnswer(tmdbId)) return
    let live = true
    void ensureRtScores(tmdbId).then(() => { if (live) answered((n) => n + 1) })
    return () => { live = false }
  }, [tmdbId])
  return getRtScores(tmdbId)
}

/**
 * A film's OMDb scores (Metacritic as `critic`, IMDb×10 as `audience`), looked up
 * when the cache has no full answer. Empty until the answer comes back.
 */
export function useOmdbScores(tmdbId: number): ScoreData {
  const [, answered] = useState(0)
  useEffect(() => {
    const hit = getCachedScores(tmdbId)
    if (hit !== undefined && 'audience' in hit) return
    let live = true
    void getRottenTomatoesScores(tmdbId).then(() => { if (live) answered((n) => n + 1) })
    return () => { live = false }
  }, [tmdbId])
  return getCachedScores(tmdbId) ?? {}
}
