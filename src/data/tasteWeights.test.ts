import { describe, it, expect } from 'vitest'
import { MAX_WEIGHT, MIN_RATED, MIN_WEIGHT, genreAffinity, tasteWeight, tasteWeightOf } from './tasteWeights'
import type { Rating, WatchEntry, WatchlistEntry } from '../types'

const watch = (tmdbId: number, ratings?: Record<string, Rating>): WatchEntry => ({
  watchedAt: '2026-01-01T20:00:00', discoveredVia: null, ratings,
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})
const listed = (tmdbId: number): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId: 'a', runtimeMin: null,
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})
const profiles = ['a', 'b']
/** Even ids are Comedy, odd ids Horror. */
const genres = (id: number) => (id % 2 === 0 ? ['Comedy'] : ['Horror'])
/** 30 watches: both profiles love every comedy and thumb down every horror film. */
const lovedComedies = Array.from({ length: 30 }, (_, i) => watch(i + 1, i % 2 === 1 ? { a: 'love', b: 'love' } : { a: 'down', b: 'down' }))

describe('genreAffinity', () => {
  it('is null below the minimum number of rated watches', () => {
    expect(genreAffinity(lovedComedies.slice(0, MIN_RATED - 1), profiles, genres)).toBeNull()
  })

  it('scores genres the household loves above those it dislikes', () => {
    const affinity = genreAffinity(lovedComedies, profiles, genres)!
    expect(affinity.get('Comedy')!).toBeGreaterThan(0)
    expect(affinity.get('Horror')!).toBeLessThan(0)
  })

  it('does not count "didn’t watch it" or unrated watches toward the minimum', () => {
    const none = Array.from({ length: 30 }, (_, i) => watch(i + 1, i % 2 ? { a: 'notWatched' } : undefined))
    expect(genreAffinity(none, profiles, genres)).toBeNull()
  })

  it('averages the profiles rather than letting the one who rated more dominate', () => {
    // a loves comedies on 20 watches; b thumbs them down on 2 watches of the same films.
    const history = Array.from({ length: 20 }, (_, i) => watch((i + 1) * 2, i < 2 ? { a: 'love', b: 'down' } : { a: 'love' }))
    const affinity = genreAffinity(history, profiles, () => ['Comedy'])!
    const a = 40 / 23, b = -2 / 5
    expect(affinity.get('Comedy')).toBeCloseTo((a + b) / 2, 5)
  })

  it('ignores films whose genres are not known yet', () => {
    const affinity = genreAffinity(lovedComedies, profiles, (id) => (id === 2 ? ['Comedy'] : undefined))!
    expect([...affinity.keys()]).toEqual(['Comedy'])
  })
})

describe('tasteWeight', () => {
  const affinity = new Map([['Comedy', 5], ['Horror', -5], ['Drama', 0.25]])
  it('stays within the bounds however strong the taste', () => {
    expect(tasteWeight(['Comedy'], affinity)).toBe(MAX_WEIGHT)
    expect(tasteWeight(['Horror'], affinity)).toBe(MIN_WEIGHT)
  })
  it('is 1 for a film with no known genres', () => {
    expect(tasteWeight(undefined, affinity)).toBe(1)
    expect(tasteWeight(['Western'], affinity)).toBe(1)
  })
  it('averages a film’s genres', () => {
    expect(tasteWeight(['Drama', 'Western'], affinity)).toBe(1.25)
  })
})

describe('tasteWeightOf', () => {
  it('is undefined while there is too little history', () => {
    expect(tasteWeightOf([], profiles, genres)).toBeUndefined()
  })
  it('weights Watchlist films by their genres', () => {
    const of = tasteWeightOf(lovedComedies, profiles, genres)!
    expect(of(listed(100))).toBeGreaterThan(1)
    expect(of(listed(101))).toBeLessThan(1)
  })
})
