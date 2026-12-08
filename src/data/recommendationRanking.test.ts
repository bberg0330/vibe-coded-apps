import { describe, it, expect } from 'vitest'
import { chooseSource, rankForHousehold, rankingPoints, householdRatings } from './recommendationRanking'
import type { RecommendationWithAttribution } from './recommendationEngine'
import type { Rating, WatchEntry } from '../types'

const actor = (id: number) => ({ tmdbId: id, name: `Actor ${id}`, character: null, profilePath: null }) as unknown as RecommendationWithAttribution['viaActors'][number]
const rec = (id: number, actors: number[], score = 70): RecommendationWithAttribution => ({
  tmdbId: id, title: `Rec ${id}`, year: 2000, posterPath: null, popularity: 1, tomatometer: score, popcornmeter: score,
  availability: { streaming: [], rent: [] }, overview: null, viaActors: actors.map(actor),
})
const watch = (id: number, ratings: Record<string, Rating> = {}, watchedAt: string | null = '2026-01-01T20:00:00Z'): WatchEntry =>
  ({ watchedAt, discoveredVia: null, ratings, movie: { tmdbId: id, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } })
const ids = (l: { tmdbId: number }[]) => l.map((m) => m.tmdbId)

describe('rankingPoints', () => {
  it('counts shared actors, then score above 70 at 0.5 per 10', () => {
    expect(rankingPoints(rec(1, [10, 11], 90), {}, new Map())).toBe(3)
    expect(rankingPoints(rec(1, [10], 65), {}, new Map())).toBe(1)
  })
  it('adds both profiles’ ratings of the actor’s other films (❤️ +2, 👍 +1, 👎 −2), ignoring Didn’t watch', () => {
    const ratings = householdRatings([watch(500, { laura: 'love', brian: 'up' }), watch(501, { brian: 'notWatched' })])
    expect(rankingPoints(rec(1, [10]), { 10: [500, 501] }, ratings)).toBe(1 + 3)
  })
  it('keeps ratings gentle: at most ±3', () => {
    const ratings = householdRatings([watch(500, { laura: 'love', brian: 'love' }), watch(501, { laura: 'love' })])
    expect(rankingPoints(rec(1, [10]), { 10: [500, 501] }, ratings)).toBe(1 + 3)
    const bad = householdRatings([watch(500, { laura: 'down', brian: 'down' })])
    expect(rankingPoints(rec(1, [10]), { 10: [500] }, bad)).toBe(1 - 3)
  })
  it('a film one of you loved and the other disliked is neutral', () => {
    const ratings = householdRatings([watch(500, { laura: 'love', brian: 'down' })])
    expect(rankingPoints(rec(1, [10]), { 10: [500] }, ratings)).toBe(1)
  })
})

describe('rankForHousehold', () => {
  it('moves films whose actors you rated well up, keeping server order on ties', () => {
    const items = [rec(1, [10]), rec(2, [11]), rec(3, [12])]
    const out = rankForHousehold(items, { 12: [500], 10: [501] }, [watch(500, { laura: 'up' }), watch(501, { laura: 'down' })])
    expect(ids(out)).toEqual([3, 2, 1])
  })
  it('with no ratings, better-scored films move up', () => {
    expect(ids(rankForHousehold([rec(1, [10], 72), rec(2, [11], 95)], {}, []))).toEqual([2, 1])
  })
})

describe('chooseSource', () => {
  const latest = watch(1).movie
  it('keeps the latest film unless you gave it 👎', () => {
    expect(chooseSource(latest, [watch(1, { brian: 'down' })], 'laura')?.tmdbId).toBe(1)
  })
  it('after a 👎, uses your most recent ❤️, then 👍, then any film you didn’t 👎', () => {
    const h = [watch(1, { laura: 'down' }), watch(2, { laura: 'up' }), watch(3, { laura: 'love' })]
    expect(chooseSource(latest, h, 'laura')?.tmdbId).toBe(3)
    expect(chooseSource(latest, h.slice(0, 2), 'laura')?.tmdbId).toBe(2)
    expect(chooseSource(latest, [watch(1, { laura: 'down' }), watch(4)], 'laura')?.tmdbId).toBe(4)
  })
  it('falls back to the latest film when everything is 👎', () => {
    expect(chooseSource(latest, [watch(1, { laura: 'down' })], 'laura')?.tmdbId).toBe(1)
  })
})
