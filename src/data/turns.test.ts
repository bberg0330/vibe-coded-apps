import { describe, it, expect } from 'vitest'
import { whoseTurn, turnLine, possessive, pickHint } from './turns'
import { PROFILES } from './profiles'
import type { WatchEntry } from '../types'

const [laura, brian] = PROFILES
const movie = { tmdbId: 1, title: 'Heat', year: 1995, posterPath: null, tomatometer: null, popcornmeter: null }
const night = (day: number, pickedBy?: string, watchedAt: string | null = `2026-12-0${day}T20:00:00.000Z`): WatchEntry =>
  ({ watchedAt, movie, discoveredVia: null, pickedBy })

describe('whoseTurn', () => {
  it('is nobody’s until the first recorded pick', () => {
    expect(whoseTurn([night(1), night(2, undefined, null)], PROFILES)).toBeNull()
  })
  it('alternates from the most recent picked night, whatever order history is in', () => {
    expect(whoseTurn([night(3, laura.id), night(1, brian.id)], PROFILES)).toBe(brian.id)
    expect(whoseTurn([night(1, laura.id), night(5, brian.id)], PROFILES)).toBe(laura.id)
  })
  it('ignores nights with no pick and Seen before', () => {
    expect(whoseTurn([night(1, laura.id), night(4), night(5, undefined, null)], PROFILES)).toBe(brian.id)
  })
  it('can ask whose turn it was before a given night', () => {
    const h = [night(1, laura.id), night(2, laura.id)]
    expect(whoseTurn(h, PROFILES, '2026-12-02T20:00:00.000Z')).toBe(brian.id)
  })
  it('keeps tonight’s picker for a second film the same night', () => {
    const h = [night(1, laura.id), night(2, brian.id)]
    expect(whoseTurn(h, PROFILES, '2026-12-02T21:00:00.000Z')).toBe(brian.id)
  })
  it('is unknown when the last pick was by a profile that no longer exists', () => {
    expect(whoseTurn([night(1, 'ghost')], PROFILES)).toBeNull()
  })
})

describe('turnLine', () => {
  it('says “Your turn” on your own device and the name otherwise', () => {
    expect(turnLine(laura.id, laura.id, PROFILES)).toBe('Your turn to pick')
    expect(turnLine(brian.id, laura.id, PROFILES)).toBe(`${brian.name}’s turn to pick`)
    expect(turnLine(null, laura.id, PROFILES)).toBeNull()
  })
})

describe('possessive and pickHint', () => {
  it('names the profile, or says your on your own device', () => {
    expect(possessive(laura.id, laura.id, PROFILES)).toBe('your')
    expect(possessive(brian.id, laura.id, PROFILES)).toBe(`${brian.name}’s`)
    expect(possessive('ghost', laura.id, PROFILES)).toBeNull()
  })
  it('explains the turn, or falls back to neutral copy', () => {
    expect(pickHint(brian.id, laura.id, PROFILES)).toBe(`It was ${brian.name}’s turn. Change it if you swapped — the next turn follows.`)
    expect(pickHint(null, laura.id, PROFILES)).toBe('The next turn follows whoever picked.')
  })
})
