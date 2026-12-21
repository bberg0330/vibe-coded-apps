import { describe, expect, it } from 'vitest'
import type { Rating, WatchEntry } from '../types'
import { MAX_FILMS, asLookupEntries, watchAgainFilms, watchedAgo } from './watchAgain'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const watch = (id: number, watchedAt: string | null, ratings?: Record<string, Rating>): WatchEntry => ({
  watchedAt, movie: { tmdbId: id, title: `Film ${id}`, year: 1999, posterPath: null, tomatometer: null, popcornmeter: null },
  discoveredVia: null, ratings,
} as WatchEntry)
const loved = { a: 'love' as Rating, b: 'love' as Rating }

describe('watchAgainFilms', () => {
  it('needs a viewing at least a year old', () => {
    expect(watchAgainFilms([watch(1, '2026-01-10T20:00:00Z', loved)], NOW)).toEqual([])
    expect(watchAgainFilms([watch(1, '2025-12-20T20:00:00Z', loved)], NOW)).toHaveLength(1)
  })

  it('judges a film by its latest viewing', () => {
    const history = [watch(1, '2023-05-01T20:00:00Z', loved), watch(1, '2026-06-01T20:00:00Z', loved)]
    expect(watchAgainFilms(history, NOW)).toEqual([])
    const sourAgain = [watch(1, '2023-05-01T20:00:00Z', loved), watch(1, '2024-06-01T20:00:00Z', { a: 'down' })]
    expect(watchAgainFilms(sourAgain, NOW)).toEqual([])
  })

  it('needs everyone who rated it to like it, and one ❤️; "didn\'t watch" is no opinion', () => {
    const old = '2024-01-01T20:00:00Z'
    expect(watchAgainFilms([watch(1, old, { a: 'up', b: 'up' })], NOW)).toEqual([])
    expect(watchAgainFilms([watch(2, old, { a: 'love', b: 'down' })], NOW)).toEqual([])
    expect(watchAgainFilms([watch(3, old, { a: 'love', b: 'notWatched' })], NOW)).toHaveLength(1)
    expect(watchAgainFilms([watch(4, old, { a: 'notWatched' })], NOW)).toEqual([])
    expect(watchAgainFilms([watch(5, old)], NOW)).toEqual([])
  })

  it('leaves out "Seen before" films with no date', () => {
    expect(watchAgainFilms([watch(1, null, loved)], NOW)).toEqual([])
  })

  it('lists everyone-loved films first, then the longest ago', () => {
    const history = [
      watch(1, '2024-03-01T20:00:00Z', { a: 'love', b: 'up' }),
      watch(2, '2025-01-01T20:00:00Z', loved),
      watch(3, '2023-01-01T20:00:00Z', loved),
    ]
    expect(watchAgainFilms(history, NOW).map((f) => [f.movie.tmdbId, f.allLoved])).toEqual([[3, true], [2, true], [1, false]])
  })

  it('exposes the cap and lookup entries', () => {
    expect(MAX_FILMS).toBe(5)
    const films = watchAgainFilms([watch(1, '2024-01-01T20:00:00Z', loved)], NOW)
    expect(asLookupEntries(films)[0].movie.tmdbId).toBe(1)
  })
})

describe('watchedAgo', () => {
  it('counts months up to two years, then years', () => {
    expect(watchedAgo('2025-10-01T00:00:00Z', NOW)).toBe('14 months ago')
    expect(watchedAgo('2024-12-01T00:00:00Z', NOW)).toBe('2 years ago')
    expect(watchedAgo('2023-10-01T00:00:00Z', NOW)).toBe('3 years ago')
  })
})
