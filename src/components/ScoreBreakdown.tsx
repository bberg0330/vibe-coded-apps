import { ScoreRows } from './ScoreRows'
import { useOmdbScores } from '../hooks/useFilmScores'
import { verdict } from '../data/scoreBlend'
import type { RtScoreData } from '../data/scores'

/**
 * A film's scores in full: the one label it earns (Critics' darling, Crowd
 * pleaser or Divisive) and the sentence that backs it up, then every score
 * (ScoreRows). No label, no sentence. The label is plain text: it isn't a
 * control. Used by the Scores sheet and the Cast screen's Scores card, never on
 * cards. .score-label, .score-sentence
 * Figma: Proposal: Score chips, sections A and B (514:3).
 */
export function ScoreBreakdown({ tmdbId, rt }: { tmdbId: number; rt: RtScoreData }) {
  const omdb = useOmdbScores(tmdbId)
  const v = verdict({ tomatometer: rt.tomatometer, popcornmeter: rt.popcornmeter, imdb: omdb.audience ?? null, metacritic: omdb.critic ?? null })
  return (
    <>
      {v && (
        <>
          <p className="score-label">{v.label}</p>
          <p className="score-sentence">{v.sentence}</p>
        </>
      )}
      <ScoreRows rt={rt} omdb={omdb} />
    </>
  )
}
