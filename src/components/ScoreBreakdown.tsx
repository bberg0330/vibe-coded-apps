import { ScoreRows } from './ScoreRows'
import { useOmdbScores } from '../hooks/useFilmScores'
import { verdict } from '../data/scoreBlend'
import type { RtScoreData } from '../data/scores'

/**
 * A film's scores in full: the one label it earns (Critics' darling, Crowd
 * pleaser or Divisive) and the sentence that backs it up, then every score
 * (ScoreRows). No label, no sentence; and none until OMDb has answered. The label is plain text: it isn't a
 * control. Used by the Scores sheet and the Cast screen's Scores card, never on
 * cards. .score-label, .score-sentence
 * Figma: 03 Screens · 26 · Scores, label states (517:9887) and Cast screen (517:9888).
 */
export function ScoreBreakdown({ tmdbId, rt }: { tmdbId: number; rt: RtScoreData }) {
  const omdb = useOmdbScores(tmdbId)
  // No label until OMDb has answered: judged on Rotten Tomatoes alone, it could
  // change (or leave scores out of its sentence) once IMDb and Metacritic arrive.
  const label = omdb && verdict({ tomatometer: rt.tomatometer, popcornmeter: rt.popcornmeter, imdb: omdb.audience ?? null, metacritic: omdb.critic ?? null })
  return (
    <>
      {label && (
        <>
          <p className="score-label">{label.label}</p>
          <p className="score-sentence">{label.sentence}</p>
        </>
      )}
      <ScoreRows rt={rt} omdb={omdb ?? {}} />
    </>
  )
}
