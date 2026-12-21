import { describe, expect, it } from 'vitest'
import type { Rating, WatchEntry } from '../types'
import { yearTaste } from './yearTaste'

const film = (id: number, ratings?: Record<string, Rating>): WatchEntry => ({
  movie: { tmdbId: id, title: `Film ${id}`, posterPath: null }, watchedAt: '2026-03-01T20:00:00Z', ratings,
} as unknown as WatchEntry)

const genres: Record<number, string[]> = {
  1: ['Drama'], 2: ['Drama', 'Comedy'], 3: ['Comedy'], 4: ['Drama'], 5: ['Thriller'], 6: ['Comedy'], 7: ['Drama'],
}
const lookup = (id: number) => genres[id]

describe('yearTaste', () => {
  it('lists the most watched genres, a film counting once per genre', () => {
    const t = yearTaste([1, 2, 3, 4, 5, 6].map((id) => film(id)), lookup)!
    expect(t.top).toEqual([{ genre: 'Comedy', films: 3 }, { genre: 'Drama', films: 3 }, { genre: 'Thriller', films: 1 }])
  })

  it('is null below five known films or 80% coverage', () => {
    expect(yearTaste([1, 2, 3, 4].map((id) => film(id)), lookup)).toBeNull()
    expect(yearTaste([1, 2, 3, 4, 5, 98, 99].map((id) => film(id)), lookup)).toBeNull() // 5 of 7 = 71%
  })

  it('shows at exactly 80% coverage', () => {
    expect(yearTaste([1, 2, 3, 4, 5, 99].map((id) => film(id)), lookup)).not.toBeNull()
  })

  it('names the best-liked genre with at least three rated films', () => {
    const up = { a: 'up' as Rating }
    const down = { a: 'down' as Rating }
    const t = yearTaste([film(1, up), film(2, up), film(4, down), film(3, up), film(6, up), film(5), film(7)], lookup)!
    // Comedy: films 2, 3, 6 all liked (3 of 3); Drama: 1, 2, 4 -> 2 of 3.
    expect(t.loved).toEqual({ genre: 'Comedy', liked: 3, rated: 3 })
  })

  it('leaves Loved most out when no genre has three rated films', () => {
    const t = yearTaste([1, 2, 3, 4, 5].map((id) => film(id, id === 1 ? { a: 'love' } : undefined)), lookup)!
    expect(t.loved).toBeNull()
  })

  it('ignores "didn\'t watch it" and needs everyone who rated to like it', () => {
    const mixed = { a: 'up' as Rating, b: 'down' as Rating }
    const skipped = { a: 'up' as Rating, b: 'notWatched' as Rating }
    const t = yearTaste([film(1, skipped), film(4, skipped), film(7, mixed), film(2), film(3)], lookup)!
    expect(t.loved).toEqual({ genre: 'Drama', liked: 2, rated: 3 })
  })
})
