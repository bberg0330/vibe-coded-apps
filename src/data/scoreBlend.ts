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

/**
 * Critics' darling / Crowd pleaser: one side's blend this many points above the other's.
 * Gaps are on the calibrated scale; 15 and 12 label about as many films (177 of 768
 * with Rotten Tomatoes scores, 2026-12-19) as 20 and 25 did on raw scores.
 */
export const LEAN_GAP = 15
/** Divisive: one side's two scores this many points apart, on the calibrated scale. */
export const SPLIT_GAP = 12

/**
 * Rotten Tomatoes counts the share of positive reviews, not how good they were, so
 * its scores run high in the middle and low at the bottom next to Metacritic and
 * IMDb. Before scores are blended or compared, each Rotten Tomatoes score is moved
 * onto its partner's scale by matching ranks: the Tomatometer at a given
 * percentile maps to Metacritic at that percentile, the Popcornmeter to IMDb×10.
 * Points are [Rotten Tomatoes, partner], straight lines between them.
 *
 * Measured 2026-12-19 from films with both scores (646 Tomatometer/Metacritic,
 * 722 Popcornmeter/IMDb) at percentiles 0, 2, 10, 25, 50, 75, 90; 0 is
 * extrapolated and 100 sits between the 90th percentile and the mean partner
 * score of films at 100%. Re-measure once Rotten Tomatoes covers more films.
 * Displays always show the real Rotten Tomatoes score.
 */
const TOMATOMETER_TO_METACRITIC: [number, number][] = [[0, 13], [10, 21], [37, 43], [65, 54], [79, 64], [90, 73], [95, 81], [97, 86], [100, 88]]
const POPCORNMETER_TO_IMDB: [number, number][] = [[0, 44], [23, 52], [41, 58], [65, 64], [77, 67], [87, 71], [93, 75], [96, 79], [100, 84]]

function interpolate(points: [number, number][], x: number): number {
  const i = points.findIndex(([px]) => px >= x)
  // Clamp outside the points: below the first, or past the last (findIndex gives -1).
  if (i === 0) return points[0][1]
  if (i === -1) return points[points.length - 1][1]
  const [x0, y0] = points[i - 1]
  const [x1, y1] = points[i]
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0)
}

/** A Tomatometer on Metacritic's scale, for blending and comparing (never for display). */
export const tomatometerOnMetacriticScale = (n: number) => interpolate(TOMATOMETER_TO_METACRITIC, n)
/** A Popcornmeter on IMDb×10's scale, for blending and comparing (never for display). */
export const popcornmeterOnImdbScale = (n: number) => interpolate(POPCORNMETER_TO_IMDB, n)

/** The four scores with Rotten Tomatoes moved onto Metacritic's and IMDb's scales. */
export function calibrated(s: FourScores): FourScores {
  return {
    ...s,
    tomatometer: s.tomatometer === null ? null : tomatometerOnMetacriticScale(s.tomatometer),
    popcornmeter: s.popcornmeter === null ? null : popcornmeterOnImdbScale(s.popcornmeter),
  }
}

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

/** The blends, with Rotten Tomatoes on the other sites' scales (see calibrated). */
export function blend(scores: FourScores): Blend {
  return blendCalibrated(calibrated(scores))
}

/** The blends of scores already on one scale. */
function blendCalibrated(s: FourScores): Blend {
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
 * first), else none. One label at most. Gaps are measured with Rotten Tomatoes on
 * the other sites' scales; the sentence quotes the real scores.
 */
export function verdict(s: FourScores): Verdict | null {
  const cal = calibrated(s)
  const { critics, audience } = blendCalibrated(cal)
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
  if (s.tomatometer !== null && cal.tomatometer !== null && s.metacritic !== null && Math.abs(cal.tomatometer - s.metacritic) >= SPLIT_GAP) {
    return { label: 'Divisive', sentence: `Critics are split: ${percent(s.tomatometer)} on the Tomatometer, ${s.metacritic} on Metacritic.` }
  }
  if (s.popcornmeter !== null && cal.popcornmeter !== null && s.imdb !== null && Math.abs(cal.popcornmeter - s.imdb) >= SPLIT_GAP) {
    return { label: 'Divisive', sentence: `Audiences are split: ${percent(s.popcornmeter)} on the Popcornmeter, ${outOf10(s.imdb)} on IMDb.` }
  }
  return null
}
