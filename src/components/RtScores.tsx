import { useEffect, useState } from 'react'
import { ensureRtScores } from '../api/rt'
import { getRtScores, hasRtAnswer } from '../data/scores'

/**
 * A film's Rotten Tomatoes scores for a card's meta row: 🍅 Tomatometer and
 * 🍿 Popcornmeter, each hidden when missing and the whole thing hidden when
 * the film has neither (no fallback to another source). The emoji are
 * decorative; the screen-reader text names the score. .score
 *
 * A film the startup load had no answer for is asked about once (/api/rt, which may look it
 * up on the spot), and the scores appear when the answer comes back.
 */
export function RtScores({ tmdbId }: { tmdbId: number }) {
  const [, answered] = useState(0)
  useEffect(() => {
    if (hasRtAnswer(tmdbId)) return
    let live = true
    void ensureRtScores(tmdbId).then(() => { if (live) answered((n) => n + 1) })
    return () => { live = false }
  }, [tmdbId])
  const rt = getRtScores(tmdbId)
  if (!rt) return null
  return (
    <>
      {rt.tomatometer !== null && (
        <span className="score" title="Tomatometer"><span aria-hidden="true">🍅</span> {rt.tomatometer}%<span className="sr-only"> Tomatometer</span></span>
      )}
      {rt.popcornmeter !== null && (
        <span className="score" title="Popcornmeter"><span aria-hidden="true">🍿</span> {rt.popcornmeter}%<span className="sr-only"> Popcornmeter</span></span>
      )}
    </>
  )
}
