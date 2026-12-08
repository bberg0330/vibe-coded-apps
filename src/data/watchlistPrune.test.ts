import { describe, it, expect } from 'vitest'
import { savedMonth, staleOnWatchlist, watchedOnWatchlist } from './watchlistPrune'
import type { WatchEntry, WatchlistEntry } from '../types'

const movie = (tmdbId: number) => ({ tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
const saved = (tmdbId: number, addedAt: string): WatchlistEntry => ({ addedAt, profileId: 'laura', movie: movie(tmdbId) })
const watch = (tmdbId: number, watchedAt: string | null) => ({ watchedAt, movie: movie(tmdbId) }) as unknown as WatchEntry
const now = new Date('2026-12-08T12:00:00Z')

describe('watchedOnWatchlist', () => {
  it('finds listed films in history, dated or Seen before', () => {
    const list = [saved(1, '2026-11-01T00:00:00Z'), saved(2, '2026-11-01T00:00:00Z'), saved(3, '2026-11-01T00:00:00Z')]
    expect(watchedOnWatchlist(list, [watch(1, '2026-11-02T00:00:00Z'), watch(3, null)]).map((e) => e.movie.tmdbId)).toEqual([1, 3])
  })
})

describe('staleOnWatchlist', () => {
  it('lists unwatched films saved over six months ago, oldest first', () => {
    const list = [
      saved(1, '2026-05-01T00:00:00Z'),
      saved(2, '2026-01-01T00:00:00Z'),
      saved(3, '2026-07-01T00:00:00Z'), // under six months
      saved(4, '2025-01-01T00:00:00Z'), // old but watched
    ]
    expect(staleOnWatchlist(list, [watch(4, null)], now).map((e) => e.movie.tmdbId)).toEqual([2, 1])
  })
  it('counts exactly six months as not yet stale', () => {
    expect(staleOnWatchlist([saved(1, '2026-06-08T12:00:00Z')], [], now)).toEqual([])
    expect(staleOnWatchlist([saved(1, '2026-06-08T11:59:00Z')], [], now)).toHaveLength(1)
  })
})

describe('savedMonth', () => {
  it('reads as month and year', () => {
    expect(savedMonth('2026-03-15T12:00:00Z')).toBe('Saved Mar 2026')
  })
})
