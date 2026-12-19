import { useOpenScores } from './ScoresSheet'
import type { ScoresFilm } from './ScoresSheet'
import { useRtScores } from '../hooks/useFilmScores'

/**
 * A film's Rotten Tomatoes scores for a card's meta row: 🍅 Tomatometer and
 * 🍿 Popcornmeter, each hidden when missing and the whole thing hidden when
 * the film has neither (no fallback to another source). The emoji are
 * decorative; the screen-reader text names the score. .score
 *
 * Inside a ScoresSheetHost the scores are a button, ending in a muted "›", that
 * opens the Scores sheet; it sits above the card's stretched open button and
 * taps as 44pt (.scores-open::before).
 *
 * A film the startup load had no answer for is asked about once (/api/rt, which may look it
 * up on the spot), and the scores appear when the answer comes back.
 */
export function RtScores({ movie }: { movie: ScoresFilm }) {
  const rt = useRtScores(movie.tmdbId)
  const openScores = useOpenScores()
  if (!rt || (rt.tomatometer === null && rt.popcornmeter === null)) return null
  const scores = (
    <>
      {rt.tomatometer !== null && (
        <span className="score" title="Tomatometer"><span aria-hidden="true">🍅</span> {rt.tomatometer}%<span className="sr-only"> Tomatometer</span></span>
      )}
      {rt.popcornmeter !== null && (
        <span className="score" title="Popcornmeter"><span aria-hidden="true">🍿</span> {rt.popcornmeter}%<span className="sr-only"> Popcornmeter</span></span>
      )}
    </>
  )
  if (!openScores) return scores
  return (
    <button
      type="button"
      className="scores-open"
      aria-haspopup="dialog"
      onClick={(e) => {
        e.stopPropagation()
        openScores({ tmdbId: movie.tmdbId, title: movie.title, year: movie.year })
      }}
    >
      {scores}
      <span className="scores-cue" aria-hidden="true">›</span>
      <span className="sr-only">, all scores for {movie.title}</span>
    </button>
  )
}
