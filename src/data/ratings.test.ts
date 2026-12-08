import { describe, it, expect } from 'vitest'
import { pendingRatings, carriedRatings, canSeeOthers, isOver, latestDatedWatch, RATING_PROMPT_MAX } from './ratings'
import type { WatchEntry } from '../types'

const NOW = Date.parse('2026-12-08T20:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const movie = (id: number) => ({ tmdbId: id, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
const night = (id: number, watchedAt: string | null, extra: Partial<WatchEntry> = {}): WatchEntry =>
  ({ watchedAt, movie: movie(id), discoveredVia: null, pickedBy: 'laura', ...extra })

describe('isOver', () => {
  it('uses the runtime when there is one', () => {
    expect(isOver(night(1, hoursAgo(1.4), { runtimeMin: 90 }), NOW)).toBe(false)
    expect(isOver(night(1, hoursAgo(1.6), { runtimeMin: 90 }), NOW)).toBe(true)
  })
  it('falls back to two hours without one', () => {
    expect(isOver(night(1, hoursAgo(1.9), { runtimeMin: null }), NOW)).toBe(false)
    expect(isOver(night(1, hoursAgo(2), {}), NOW)).toBe(true)
  })
  it('is never true for a Seen before entry', () => {
    expect(isOver(night(1, null), NOW)).toBe(false)
  })
})

describe('pendingRatings', () => {
  it('asks about ✓ watches that are over, newest first', () => {
    const h = [night(1, hoursAgo(30)), night(2, hoursAgo(3)), night(3, hoursAgo(0.5))]
    expect(pendingRatings(h, 'laura', NOW).map((e) => e.movie.tmdbId)).toEqual([2, 1])
  })
  it('skips watches without a pick (logged before launch, or via Log a film)', () => {
    expect(pendingRatings([night(1, hoursAgo(5), { pickedBy: undefined })], 'laura', NOW)).toEqual([])
  })
  it('skips what this profile rated or dismissed, but still asks the other profile', () => {
    const h = [night(1, hoursAgo(5), { ratings: { laura: 'up' } }), night(2, hoursAgo(5), { ratingPromptDone: ['laura'] })]
    expect(pendingRatings(h, 'laura', NOW)).toEqual([])
    expect(pendingRatings(h, 'brian', NOW)).toHaveLength(2)
  })
  it('leaves out watches older than 30 days', () => {
    expect(pendingRatings([night(1, hoursAgo(24 * 31))], 'laura', NOW)).toEqual([])
  })
  it(`asks about ${RATING_PROMPT_MAX} at most`, () => {
    const h = Array.from({ length: 8 }, (_, i) => night(i, hoursAgo(5 + i)))
    expect(pendingRatings(h, 'laura', NOW)).toHaveLength(RATING_PROMPT_MAX)
  })
})

describe('carriedRatings', () => {
  it("keeps each person's latest real rating; Didn't watch doesn't carry", () => {
    const h = [
      night(1, hoursAgo(500), { ratings: { laura: 'down', brian: 'up' } }),
      night(1, hoursAgo(100), { ratings: { laura: 'love', brian: 'notWatched' } }),
      night(2, hoursAgo(50), { ratings: { laura: 'down' } }),
    ]
    expect(carriedRatings(h, 1)).toEqual({ laura: 'love', brian: 'up' })
  })
})

describe('canSeeOthers', () => {
  it('only after rating or skipping', () => {
    expect(canSeeOthers(night(1, hoursAgo(5), { ratings: { brian: 'up' } }), 'laura')).toBe(false)
    expect(canSeeOthers(night(1, hoursAgo(5), { ratings: { laura: 'notWatched' } }), 'laura')).toBe(true)
    expect(canSeeOthers(night(1, hoursAgo(5), { ratingPromptDone: ['laura'] }), 'laura')).toBe(true)
  })
})

describe('latestDatedWatch', () => {
  it('is the newest movie night of that film', () => {
    const h = [night(1, hoursAgo(50)), night(1, null), night(1, hoursAgo(5)), night(2, hoursAgo(1))]
    expect(latestDatedWatch(h, 1)?.watchedAt).toBe(hoursAgo(5))
    expect(latestDatedWatch(h, 9)).toBeNull()
  })
})
