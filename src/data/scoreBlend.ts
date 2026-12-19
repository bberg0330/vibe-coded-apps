// How Movie Night reads a film's four public scores together: a critics blend,
// an audience blend and an overall score, and the one label (if any) that says
// how they compare. Decisions: see the "Score chips" PR description.
import type { Movie } from '../types'
import type { RtScoreData, ScoreData } from './scores'

/**
 * A film's four public scores, each null when the site has none. IMDb is ×10 (0-100)
 * to share the others' scale, as ScoreData.audience stores it.
 */
export type FourScores = {
  tomatometer: number | null
  popcornmeter: number | null
  imdb: number | null
  metacritic: number | null
}

export type Blend = {
  /** Tomatometer and Metacritic, averaged over whichever it has; null with neither. */
  critics: number | null
  /** Popcornmeter and IMDb×10, averaged over whichever it has; null with neither. */
  audience: number | null
  /** Critics and audience averaged, or whichever side it has; null with no scores. */
  overall: number | null
}

/** Critics' darling / Crowd pleaser: one side's blend this many points above the other's. */
export const LEAN_GAP = 20
/** Divisive: one side's two scores this many points apart. */
export const SPLIT_GAP = 25

/** The average of the values present, or null when none are. */
export function mean(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null)
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0) / present.length
}

/**
 * A film's four scores from a Movie, whose `tomatometer` and `popcornmeter` fields hold
 * Metacritic and IMDb×10 (the names predate Rotten Tomatoes), plus its Rotten Tomatoes scores.
 */
export function movieScores(movie: Pick<Movie, 'tomatometer' | 'popcornmeter'>, rt: RtScoreData | null | undefined): FourScores {
  return {
    tomatometer: rt?.tomatometer ?? null,
    popcornmeter: rt?.popcornmeter ?? null,
    imdb: movie.popcornmeter,
    metacritic: movie.tomatometer,
  }
}

/** A film's four scores from the score cache's entry: OMDb's `critic` (Metacritic) and `audience` (IMDb×10), and its `rt`. */
export function scoreDataScores(score: ScoreData | undefined): FourScores {
  return {
    tomatometer: score?.rt?.tomatometer ?? null,
    popcornmeter: score?.rt?.popcornmeter ?? null,
    imdb: score?.audience ?? null,
    metacritic: score?.critic ?? null,
  }
}

/** A Movie's blends, Rotten Tomatoes included: `blend(movieScores(movie, rt))`. */
export function movieBlend(movie: Pick<Movie, 'tomatometer' | 'popcornmeter'>, rt: RtScoreData | null | undefined): Blend {
  return blend(movieScores(movie, rt))
}

export function blend(s: FourScores): Blend {
  const critics = mean([s.tomatometer, s.metacritic])
  const audience = mean([s.popcornmeter, s.imdb])
  return { critics, audience, overall: mean([critics, audience]) }
}

export type ScoreLabel = 'Critics’ darling' | 'Crowd pleaser' | 'Divisive'

/** The one label a film earns, with the sentence that backs it up. */
export type Verdict = { label: ScoreLabel; sentence: string }

/** Each score as its site shows it: Rotten Tomatoes as a percentage, IMDb out of 10 (from ×10), Metacritic out of 100. */
export const scoreText = {
  percent: (n: number) => `${n}%`,
  imdb: (imdbTimes10: number) => (imdbTimes10 / 10).toFixed(1),
  metacritic: (n: number) => String(n),
}
const { percent, imdb: outOf10 } = scoreText

/** "96% and 88": one side's scores, Rotten Tomatoes first, skipping any it lacks. */
function sideText(rt: number | null, other: number | null, otherFormat: (n: number) => string): string {
  return [rt === null ? null : percent(rt), other === null ? null : otherFormat(other)].filter(Boolean).join(' and ')
}

/**
 * The film's label: Critics' darling or Crowd pleaser when one side's blend leads
 * by LEAN_GAP (needs a score on each side), else Divisive when one side's own two
 * scores are SPLIT_GAP apart (needs both of that side's scores; critics checked
 * first), else none. One label at most.
 */
export function verdict(s: FourScores): Verdict | null {
  const { critics, audience } = blend(s)
  const fromCritics = sideText(s.tomatometer, s.metacritic, scoreText.metacritic)
  const fromAudiences = sideText(s.popcornmeter, s.imdb, outOf10)
  if (critics !== null && audience !== null) {
    if (critics - audience >= LEAN_GAP) {
      return { label: 'Critics’ darling', sentence: `Critics rate it higher than audiences: ${fromCritics} from critics, ${fromAudiences} from audiences.` }
    }
    if (audience - critics >= LEAN_GAP) {
      return { label: 'Crowd pleaser', sentence: `Audiences rate it higher than critics: ${fromAudiences} from audiences, ${fromCritics} from critics.` }
    }
  }
  if (s.tomatometer !== null && s.metacritic !== null && Math.abs(s.tomatometer - s.metacritic) >= SPLIT_GAP) {
    return { label: 'Divisive', sentence: `Critics are split: ${percent(s.tomatometer)} on the Tomatometer, ${s.metacritic} on Metacritic.` }
  }
  if (s.popcornmeter !== null && s.imdb !== null && Math.abs(s.popcornmeter - s.imdb) >= SPLIT_GAP) {
    return { label: 'Divisive', sentence: `Audiences are split: ${percent(s.popcornmeter)} on the Popcornmeter, ${outOf10(s.imdb)} on IMDb.` }
  }
  return null
}
