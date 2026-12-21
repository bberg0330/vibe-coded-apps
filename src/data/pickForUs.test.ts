import { describe, it, expect } from 'vitest'
import { pickPool, fitsRuntime, nextPick, formatRuntime, streamableOnly } from './pickForUs'
import type { WatchlistEntry } from '../types'

const entry = (tmdbId: number, profileId: string, runtimeMin?: number | null): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId, runtimeMin,
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})

describe('pickPool', () => {
  const list = [entry(1, 'a'), entry(2, 'b'), entry(3, 'b')]
  it('draws from the films whoever’s turn it is added', () => {
    expect(pickPool(list, 'b')).toEqual({ films: [list[1], list[2]], owner: 'b' })
  })
  it('falls back to the whole list with no turn, or when they added nothing', () => {
    expect(pickPool(list, null)).toEqual({ films: list, owner: null })
    expect(pickPool(list, 'c')).toEqual({ films: list, owner: null })
  })
})

describe('fitsRuntime', () => {
  const list = [entry(1, 'a', 80), entry(2, 'a', 110), entry(3, 'a', 150), entry(4, 'a', null), entry(5, 'a')]
  it('keeps films under the limit, and any with an unknown runtime', () => {
    expect(fitsRuntime(list, 'any')).toHaveLength(5)
    expect(fitsRuntime(list, 'under2h').map((e) => e.movie.tmdbId)).toEqual([1, 2, 4, 5])
    expect(fitsRuntime(list, 'under90').map((e) => e.movie.tmdbId)).toEqual([1, 4, 5])
  })
})

describe('nextPick', () => {
  const list = [entry(1, 'a'), entry(2, 'a'), entry(3, 'a')]
  it('is null with nothing to pick', () => {
    expect(nextPick([], [])).toBeNull()
  })
  it('skips films already shown', () => {
    expect(nextPick(list, [1, 2], () => 0)?.movie.tmdbId).toBe(3)
  })
  it('starts over once every film was shown, never repeating the last one straight away', () => {
    expect(nextPick(list, [1, 2, 3], () => 0.99)?.movie.tmdbId).toBe(2)
    expect(nextPick([list[0]], [1])?.movie.tmdbId).toBe(1)
  })

  describe('with weights', () => {
    // Film 1 is twice as likely as 2 and 3: the dice land on 1 for the first half of the range.
    const weightOf = (e: WatchlistEntry) => (e.movie.tmdbId === 1 ? 2 : 1)
    it('picks in proportion to the weights', () => {
      expect(nextPick(list, [], () => 0, weightOf)?.movie.tmdbId).toBe(1)
      expect(nextPick(list, [], () => 0.49, weightOf)?.movie.tmdbId).toBe(1)
      expect(nextPick(list, [], () => 0.51, weightOf)?.movie.tmdbId).toBe(2)
      expect(nextPick(list, [], () => 0.99, weightOf)?.movie.tmdbId).toBe(3)
    })
    it('still skips films already shown', () => {
      expect(nextPick(list, [1], () => 0, weightOf)?.movie.tmdbId).toBe(2)
    })
  })
})

describe('formatRuntime', () => {
  it('reads as hours and minutes', () => {
    expect(formatRuntime(170)).toBe('2h 50m')
    expect(formatRuntime(120)).toBe('2h')
    expect(formatRuntime(45)).toBe('45m')
  })
})


const se = (tmdbId: number) => ({ addedAt: '', profileId: 'b', movie: { tmdbId, title: String(tmdbId), year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } }) as WatchlistEntry

describe('streamableOnly', () => {
  const streaming = new Map([[1, ['netflix' as const]], [2, ['hbomax' as const]], [3, []]])
  it('keeps films on a switched-on service and drops the rest and the unknown', () => {
    expect(streamableOnly([se(1), se(2), se(3), se(4)], streaming, ['netflix']).map((f) => f.movie.tmdbId)).toEqual([1])
  })
  it('keeps nothing with no services switched on', () => {
    expect(streamableOnly([se(1), se(2)], streaming, [])).toEqual([])
  })
  it('counts a film on Plex as streamable, even when TMDB has no answer', () => {
    expect(streamableOnly([se(1), se(2), se(4)], streaming, ['netflix'], new Set([2, 4])).map((f) => f.movie.tmdbId)).toEqual([1, 2, 4])
  })
})
