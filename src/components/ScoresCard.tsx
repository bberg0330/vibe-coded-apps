import { ScoreBreakdown } from './ScoreBreakdown'
import { useRtScores } from '../hooks/useFilmScores'

/**
 * The Cast screen's Scores section: its label and every score, under the film's header card.
 * Hidden when the film has no Rotten Tomatoes score, like the sheet.
 * Figma: Proposal: Rotten Tomatoes scores, section D ScoresCard (510:9402).
 */
export function ScoresCard({ tmdbId }: { tmdbId: number }) {
  const rt = useRtScores(tmdbId)
  if (!rt) return null
  return (
    <section aria-labelledby="scores-heading">
      <h2 id="scores-heading">Scores</h2>
      <div className="scores-card">
        <ScoreBreakdown tmdbId={tmdbId} rt={rt} />
      </div>
    </section>
  )
}
