import { useEffect, useMemo, useState } from 'react'
import { ensureRtScores } from '../api/rt'
import { getRottenTomatoesScores } from '../api/omdb'
import { getCachedScores, getRtScores, hasRtAnswer } from '../data/scores'
import type { RtScoreData, ScoreData } from '../data/scores'

/**
 * Asks once, per film, for an answer the cache doesn't hold yet, and re-renders
 * when it comes back. The caller reads the answer from the cache.
 */
function useAskOnce(tmdbId: number, answered: (tmdbId: number) => boolean, ask: (tmdbId: number) => Promise<unknown>): void {
  const [, rerender] = useState(0)
  useEffect(() => {
    if (answered(tmdbId)) return
    let live = true
    void ask(tmdbId).then(() => { if (live) rerender((n) => n + 1) })
    return () => { live = false }
  }, [tmdbId, answered, ask])
}

/** True when the cache answers both OMDb halves; `audience: null` is an answer, a missing key is not. */
const hasOmdbAnswer = (tmdbId: number) => {
  const hit = getCachedScores(tmdbId)
  return hit !== undefined && 'audience' in hit
}

/**
 * A film's Rotten Tomatoes scores, or null when it has none (or no answer yet).
 * A film the startup load had no answer for is asked about once (/api/rt, which may
 * look it up on the spot), and the component re-renders when the answer comes back.
 */
export function useRtScores(tmdbId: number): RtScoreData | null {
  useAskOnce(tmdbId, hasRtAnswer, ensureRtScores)
  return getRtScores(tmdbId)
}

/**
 * Rotten Tomatoes scores for a list of films, for screens that sort or filter by them.
 * Asks once for each film the cache has no answer for, and returns a new lookup
 * whenever an answer lands, so a memo keyed on it re-sorts.
 */
export function useRtScoresFor(tmdbIds: number[]): (tmdbId: number) => RtScoreData | null {
  const [answered, setAnswered] = useState(0)
  const key = tmdbIds.join(',')
  useEffect(() => {
    let live = true
    for (const id of key ? key.split(',').map(Number) : []) {
      if (!hasRtAnswer(id)) void ensureRtScores(id).then(() => { if (live) setAnswered((n) => n + 1) })
    }
    return () => { live = false }
  }, [key])
  // `answered` is the point: a new function each time an answer lands.
  return useMemo(() => (tmdbId: number) => getRtScores(tmdbId), [answered, key])
}

/**
 * OMDb scores for a list of films, for screens that sort or filter by them. Asks once
 * (batched) for each film the cache has no full answer for, and returns a new lookup
 * whenever an answer lands, so a memo keyed on it re-sorts. The lookup gives the cached
 * entry, full or not; the caller decides what counts as an answer.
 */
export function useOmdbScoresFor(tmdbIds: number[]): (tmdbId: number) => ScoreData | undefined {
  const [answered, setAnswered] = useState(0)
  const key = tmdbIds.join(',')
  useEffect(() => {
    let live = true
    for (const id of key ? key.split(',').map(Number) : []) {
      if (!hasOmdbAnswer(id)) void getRottenTomatoesScores(id).then(() => { if (live) setAnswered((n) => n + 1) })
    }
    return () => { live = false }
  }, [key])
  // `answered` is the point: a new function each time an answer lands.
  return useMemo(() => (tmdbId: number) => getCachedScores(tmdbId), [answered, key])
}

/**
 * A film's OMDb scores (Metacritic as `critic`, IMDb×10 as `audience`), looked up
 * when the cache has no full answer. Null until the answer comes back, so a caller
 * can tell "not answered yet" from "no score".
 * (getRottenTomatoesScores is OMDb's lookup; the name predates the switch.)
 */
export function useOmdbScores(tmdbId: number): ScoreData | null {
  useAskOnce(tmdbId, hasOmdbAnswer, getRottenTomatoesScores)
  return hasOmdbAnswer(tmdbId) ? getCachedScores(tmdbId)! : null
}
