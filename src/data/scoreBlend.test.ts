import { describe, it, expect } from 'vitest'
import { blend, movieScores, scoreDataScores, verdict, type FourScores } from './scoreBlend'
import { rt } from './rtScores.testutil'

const scores = (tomatometer: number | null, metacritic: number | null, popcornmeter: number | null, imdb: number | null): FourScores =>
  ({ tomatometer, metacritic, popcornmeter, imdb })

describe('blend', () => {
  it('averages each side, then the two sides', () => {
    expect(blend(scores(96, 88, 62, 68))).toEqual({ critics: 92, audience: 65, overall: 78.5 })
  })

  it('uses whatever a side has, and whichever side there is', () => {
    expect(blend(scores(90, null, null, 70))).toEqual({ critics: 90, audience: 70, overall: 80 })
    expect(blend(scores(null, null, 80, 70))).toEqual({ critics: null, audience: 75, overall: 75 })
    expect(blend(scores(null, null, null, null))).toEqual({ critics: null, audience: null, overall: null })
  })
})

describe('verdict', () => {
  it('calls a film the critics lead by 20 or more a Critics’ darling, naming every score', () => {
    expect(verdict(scores(96, 88, 62, 68))).toEqual({
      label: 'Critics’ darling',
      sentence: 'Critics rate it higher than audiences: 96% and 88 from critics, 62% and 6.8 from audiences.',
    })
  })

  it('calls a film audiences lead by 20 or more a Crowd pleaser, audiences first', () => {
    expect(verdict(scores(41, 38, 92, 79))).toEqual({
      label: 'Crowd pleaser',
      sentence: 'Audiences rate it higher than critics: 92% and 7.9 from audiences, 41% and 38 from critics.',
    })
  })

  it('gives no lean label at a gap under 20', () => {
    expect(verdict(scores(80, 80, 61, 61))).toBeNull() // 19 apart
    expect(verdict(scores(80, 80, 60, 60))?.label).toBe('Critics’ darling') // 20 apart
  })

  it('needs a score on each side to lean, and names only the scores it has', () => {
    expect(verdict(scores(95, null, null, null))).toBeNull()
    expect(verdict(scores(95, null, null, 60))).toEqual({
      label: 'Critics’ darling',
      sentence: 'Critics rate it higher than audiences: 95% from critics, 6.0 from audiences.',
    })
  })

  it('calls a film Divisive when the critics’ two scores are 25 or more apart', () => {
    expect(verdict(scores(88, 52, 80, 72))).toEqual({
      label: 'Divisive',
      sentence: 'Critics are split: 88% on the Tomatometer, 52 on Metacritic.',
    })
  })

  it('calls a film Divisive when the audience’s two scores are 25 or more apart', () => {
    expect(verdict(scores(70, 72, 90, 56))).toEqual({
      label: 'Divisive',
      sentence: 'Audiences are split: 90% on the Popcornmeter, 5.6 on IMDb.',
    })
  })

  it('calls a side split at 25 points apart, not 24', () => {
    expect(verdict(scores(85, 61, 70, 70))).toBeNull() // critics 24 apart
    expect(verdict(scores(85, 60, 70, 70))?.label).toBe('Divisive') // critics 25 apart
    expect(verdict(scores(70, 70, 85, 61))).toBeNull() // audiences 24 apart
    expect(verdict(scores(70, 70, 85, 60))?.sentence).toBe('Audiences are split: 85% on the Popcornmeter, 6.0 on IMDb.')
  })

  it('needs both of a side’s scores to call it split', () => {
    expect(verdict(scores(95, null, 90, null))).toBeNull()
  })

  it('prefers a lean label over Divisive, and checks critics first for a split', () => {
    expect(verdict(scores(99, 60, 40, 42))?.label).toBe('Critics’ darling')
    expect(verdict(scores(90, 60, 90, 60))?.sentence).toMatch(/^Critics are split/)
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
