import { getRtScores } from '../data/scores'

/**
 * A film's Rotten Tomatoes scores for a card's meta row: 🍅 Tomatometer and
 * 🍿 Popcornmeter, each hidden when missing and the whole thing hidden when
 * the film has neither (no fallback to another source). The emoji are
 * decorative; the screen-reader text names the score. .score
 */
export function RtScores({ tmdbId }: { tmdbId: number }) {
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
