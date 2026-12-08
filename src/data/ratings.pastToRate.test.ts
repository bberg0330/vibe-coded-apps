import { describe, it, expect, beforeEach } from 'vitest'
import { pastToRate, ratePastPrompted, markRatePastPrompted } from './ratings'
import type { WatchEntry } from '../types'

const NOW = Date.parse('2026-12-08T20:00:00Z')
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const movie = (id: number) => ({ tmdbId: id, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
const watch = (id: number, watchedAt: string | null, extra: Partial<WatchEntry> = {}): WatchEntry =>
  ({ watchedAt, movie: movie(id), discoveredVia: null, ...extra })
const ids = (h: WatchEntry[]) => h.map((e) => e.movie.tmdbId)

describe('pastToRate', () => {
  it('lists movie nights newest first, then Seen before most recently marked first', () => {
    const h = [watch(1, daysAgo(400)), watch(10, null), watch(2, daysAgo(3)), watch(11, null)]
    expect(ids(pastToRate(h, 'laura', NOW))).toEqual([2, 1, 11, 10])
  })
  it('includes films with no pick and older than 30 days (unlike the prompt)', () => {
    expect(ids(pastToRate([watch(1, daysAgo(90))], 'laura', NOW))).toEqual([1])
  })
  it('asks once per film, about its latest viewing', () => {
    const h = [watch(1, daysAgo(100)), watch(1, daysAgo(5)), watch(1, null)]
    const out = pastToRate(h, 'laura', NOW)
    expect(out).toHaveLength(1)
    expect(out[0].watchedAt).toBe(daysAgo(5))
  })
  it('leaves out a film rated on any viewing, per profile', () => {
    const h = [watch(1, daysAgo(100), { ratings: { laura: 'up' } }), watch(1, daysAgo(5))]
    expect(pastToRate(h, 'laura', NOW)).toEqual([])
    expect(ids(pastToRate(h, 'brian', NOW))).toEqual([1])
  })
  it('leaves out a skipped viewing for that profile only', () => {
    const h = [watch(1, null, { ratingPromptDone: ['laura'] })]
    expect(pastToRate(h, 'laura', NOW)).toEqual([])
    expect(ids(pastToRate(h, 'brian', NOW))).toEqual([1])
  })
  it('waits until tonight’s film is over', () => {
    expect(pastToRate([watch(1, new Date(NOW - 3_600_000).toISOString())], 'laura', NOW)).toEqual([])
  })
})

describe('ratePastPrompted', () => {
  beforeEach(() => localStorage.clear())
  it('is per profile and remembered', () => {
    expect(ratePastPrompted('laura')).toBe(false)
    markRatePastPrompted('laura')
    expect(ratePastPrompted('laura')).toBe(true)
    expect(ratePastPrompted('brian')).toBe(false)
  })
})
