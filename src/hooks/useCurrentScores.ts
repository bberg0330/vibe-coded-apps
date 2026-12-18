import { useEffect, useState } from 'react'
import { getRottenTomatoesScores } from '../api/omdb'

type Scored = { tmdbId: number; tomatometer?: number | null; popcornmeter?: number | null }

/**
 * A stored entry (watchlist or history) keeps the scores known when it was
 * saved. That snapshot can be missing or stale (saved when the critic score
 * was still Rotten Tomatoes, now Metacritic), so rows always look the scores
 * up and match the film's own screen. A cache hit costs no request; the stored
 * snapshot shows until the lookup answers and stays if it never does.
 */
export function useCurrentScores<M extends Scored>(stored: M): M & { tomatometer: number | null; popcornmeter: number | null } {
  // Kept with the film it belongs to, so a row reused for another film never shows the last one's scores.
  const [lookup, setLookup] = useState<{ tmdbId: number; critic?: number | null; audience?: number | null } | null>(null)
  useEffect(() => {
    let cancelled = false
    getRottenTomatoesScores(stored.tmdbId)
      .then((s) => { if (!cancelled) setLookup({ tmdbId: stored.tmdbId, ...s }) })
      .catch(() => undefined) // No answer: the row keeps whatever it stored.
    return () => { cancelled = true }
  }, [stored.tmdbId])
  const fetched = lookup?.tmdbId === stored.tmdbId ? lookup : null
  return {
    ...stored,
    // A looked-up null means "no critic score": it beats the stored snapshot, which may be
    // an old Rotten Tomatoes number. Only an absent answer (lookup failed) keeps the stored one.
    tomatometer: fetched?.critic !== undefined ? fetched.critic : stored.tomatometer ?? null,
    popcornmeter: fetched?.audience ?? stored.popcornmeter ?? null,
  }
}
