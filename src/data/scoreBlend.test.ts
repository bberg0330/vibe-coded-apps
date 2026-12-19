import { describe, it, expect } from 'vitest'
import { blend, calibrated, movieScores, popcornmeterOnImdbScale, scoreDataScores, tomatometerOnMetacriticScale, verdict, type FourScores } from './scoreBlend'
import { rt } from './rtScores.testutil'

const scores = (tomatometer: number | null, metacritic: number | null, popcornmeter: number | null, imdb: number | null): FourScores =>
  ({ tomatometer, metacritic, popcornmeter, imdb })

// Rotten Tomatoes values in these tests are mostly calibration points, whose
// calibrated values are whole: Tomatometer 90 → 73, 97 → 86; Popcornmeter 87 → 71, 100 → 84.

describe('calibration', () => {
  it('moves Rotten Tomatoes onto Metacritic’s and IMDb’s scales, between and at the measured points', () => {
    expect(tomatometerOnMetacriticScale(90)).toBe(73)
    expect(tomatometerOnMetacriticScale(84.5)).toBe(68.5) // halfway from 79 → 64 to 90 → 73
    expect(tomatometerOnMetacriticScale(0)).toBe(13)
    expect(tomatometerOnMetacriticScale(100)).toBe(88)
    expect(popcornmeterOnImdbScale(87)).toBe(71)
    expect(popcornmeterOnImdbScale(100)).toBe(84)
  })

  it('never reorders scores', () => {
    for (let n = 1; n <= 100; n++) {
      expect(tomatometerOnMetacriticScale(n)).toBeGreaterThan(tomatometerOnMetacriticScale(n - 1))
      expect(popcornmeterOnImdbScale(n)).toBeGreaterThan(popcornmeterOnImdbScale(n - 1))
    }
  })

  it('clamps a score outside 0-100 to the nearest end rather than reordering it', () => {
    expect(tomatometerOnMetacriticScale(101)).toBe(88)
    expect(tomatometerOnMetacriticScale(-5)).toBe(13)
    expect(popcornmeterOnImdbScale(101)).toBe(84)
  })

  it('leaves Metacritic, IMDb and missing scores alone', () => {
    expect(calibrated(scores(null, 77, 87, 69))).toEqual(scores(null, 77, 71, 69))
  })
})

describe('blend', () => {
  it('averages each side, then the two sides, with Rotten Tomatoes calibrated', () => {
    expect(blend(scores(90, 77, 87, 69))).toEqual({ critics: 75, audience: 70, overall: 72.5 })
  })

  it('uses whatever a side has, and whichever side there is', () => {
    expect(blend(scores(90, null, null, 70))).toEqual({ critics: 73, audience: 70, overall: 71.5 })
    expect(blend(scores(null, null, 87, 71))).toEqual({ critics: null, audience: 71, overall: 71 })
    expect(blend(scores(null, null, null, null))).toEqual({ critics: null, audience: null, overall: null })
  })
})

describe('verdict', () => {
  it('calls a film the critics lead by 15 or more a Critics’ darling, naming every score', () => {
    expect(verdict(scores(96, 88, 62, 68))).toEqual({
      label: 'Critics’ darling',
      sentence: 'Critics rate it higher than audiences: 96% and 88 from critics, 62% and 6.8 from audiences.',
    })
  })

  it('calls a film audiences lead by 15 or more a Crowd pleaser, audiences first', () => {
    expect(verdict(scores(41, 38, 92, 79))).toEqual({
      label: 'Crowd pleaser',
      sentence: 'Audiences rate it higher than critics: 92% and 7.9 from audiences, 41% and 38 from critics.',
    })
  })

  it('gives no lean label at a gap under 15', () => {
    expect(verdict(scores(null, 80, null, 66))).toBeNull() // 14 apart
    expect(verdict(scores(null, 80, null, 65))?.label).toBe('Critics’ darling') // 15 apart
  })

  it('needs a score on each side to lean, and names only the scores it has', () => {
    expect(verdict(scores(95, null, null, null))).toBeNull()
    expect(verdict(scores(95, null, null, 60))).toEqual({
      label: 'Critics’ darling',
      sentence: 'Critics rate it higher than audiences: 95% from critics, 6.0 from audiences.',
    })
  })

  it('calls a film Divisive when the critics’ two scores are 12 or more apart', () => {
    expect(verdict(scores(97, 60, 80, 72))).toEqual({
      label: 'Divisive',
      sentence: 'Critics are split: 97% on the Tomatometer, 60 on Metacritic.',
    })
  })

  it('measures a split on one scale, so Rotten Tomatoes running high isn’t a split', () => {
    expect(verdict(scores(90, 64, 77, 67))).toBeNull() // 26 apart as shown, 9 once calibrated
  })

  it('calls a film Divisive when the audience’s two scores are 12 or more apart', () => {
    expect(verdict(scores(79, 64, 100, 58))).toEqual({
      label: 'Divisive',
      sentence: 'Audiences are split: 100% on the Popcornmeter, 5.8 on IMDb.',
    })
  })

  it('calls a side split at 12 points apart, not 11', () => {
    expect(verdict(scores(90, 62, 70, 70))).toBeNull() // critics 11 apart, calibrated
    expect(verdict(scores(90, 61, 70, 70))?.label).toBe('Divisive') // critics 12 apart
    expect(verdict(scores(90, 73, 87, 60))).toBeNull() // audiences 11 apart
    expect(verdict(scores(90, 73, 87, 59))?.sentence).toBe('Audiences are split: 87% on the Popcornmeter, 5.9 on IMDb.')
  })

  it('needs both of a side’s scores to call it split', () => {
    expect(verdict(scores(95, null, 90, null))).toBeNull()
  })

  it('prefers a lean label over Divisive, and checks critics first for a split', () => {
    expect(verdict(scores(99, 60, 40, 42))?.label).toBe('Critics’ darling')
    expect(verdict(scores(97, 60, 96, 53))?.sentence).toMatch(/^Critics are split/)
  })

  it('gives no label when the scores agree', () => {
    expect(verdict(scores(84, 75, 81, 76))).toBeNull()
  })
})

describe('movieScores', () => {
  it('reads Metacritic and IMDb from a Movie and the Tomatometer and Popcornmeter from Rotten Tomatoes', () => {
    expect(movieScores({ tomatometer: 74, popcornmeter: 81 }, rt(91, 85))).toEqual({ tomatometer: 91, popcornmeter: 85, imdb: 81, metacritic: 74 })
  })
  it('leaves the Rotten Tomatoes scores null without an answer', () => {
    expect(movieScores({ tomatometer: 74, popcornmeter: null }, null)).toEqual({ tomatometer: null, popcornmeter: null, imdb: null, metacritic: 74 })
  })
})

describe('scoreDataScores', () => {
  it('reads Metacritic and IMDb from the OMDb answer and the Rotten Tomatoes scores beside it', () => {
    expect(scoreDataScores({ critic: 74, audience: 81, rt: rt(91, 85) })).toEqual({ tomatometer: 91, popcornmeter: 85, imdb: 81, metacritic: 74 })
  })
  it('gives all nulls without an answer', () => {
    expect(scoreDataScores(undefined)).toEqual({ tomatometer: null, popcornmeter: null, imdb: null, metacritic: null })
  })
})
