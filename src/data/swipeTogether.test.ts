import { describe, it, expect } from 'vitest'
import { DECK_SIZE, buildDeck, matchesOf } from './swipeTogether'
import type { WatchlistEntry } from '../types'

const entry = (tmdbId: number): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', runtimeMin: null,
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})
const ids = (films: WatchlistEntry[]) => films.map((e) => e.movie.tmdbId)

describe('buildDeck', () => {
  it('puts the best score first and unscored films last', () => {
    const scores: Record<number, number | null> = { 1: 70, 2: null, 3: 90, 4: 80 }
    expect(ids(buildDeck([1, 2, 3, 4].map(entry), (e) => scores[e.movie.tmdbId]))).toEqual([3, 4, 1, 2])
  })

  it('keeps the given order for equal scores', () => {
    expect(ids(buildDeck([5, 4, 3].map(entry), () => 80))).toEqual([5, 4, 3])
  })

  it('stops at ten films', () => {
    const films = Array.from({ length: 14 }, (_, i) => entry(i + 1))
    expect(buildDeck(films, (e) => e.movie.tmdbId)).toHaveLength(DECK_SIZE)
    expect(ids(buildDeck(films, (e) => e.movie.tmdbId))[0]).toBe(14)
  })

  it('is empty for an empty list', () => {
    expect(buildDeck([], () => 1)).toEqual([])
  })
})

describe('matchesOf', () => {
  const deck = [1, 2, 3].map(entry)
  it('keeps the films everyone liked, in deck order', () => {
    expect(ids(matchesOf(deck, [new Set([3, 1]), new Set([1, 2, 3])]))).toEqual([1, 3])
  })
  it('is empty when nobody agrees', () => {
    expect(matchesOf(deck, [new Set([1]), new Set([2])])).toEqual([])
  })
})
