import { describe, it, expect } from 'vitest'
import { chooseSource, rankForHousehold, rankingPoints, householdRatings, parseActorFilms } from './recommendationRanking'
import type { RecommendationWithAttribution } from './recommendationEngine'
import type { Rating, WatchEntry } from '../types'
import { rt } from './rtScores.testutil'

const actor = (id: number) => ({ tmdbId: id, name: `Actor ${id}`, character: null, profilePath: null }) as unknown as RecommendationWithAttribution['viaActors'][number]
const rec = (id: number, actors: number[], score = 70): RecommendationWithAttribution => ({
  tmdbId: id, title: `Rec ${id}`, year: 2000, posterPath: null, popularity: 1, tomatometer: score, popcornmeter: score,
  availability: { streaming: [], rent: [] }, overview: null, viaActors: actors.map(actor),
})
const watch = (id: number, ratings: Record<string, Rating> = {}, watchedAt: string | null = '2026-01-01T20:00:00Z'): WatchEntry =>
  ({ watchedAt, discoveredVia: null, ratings, movie: { tmdbId: id, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } })
const ids = (l: { tmdbId: number }[]) => l.map((m) => m.tmdbId)

describe('rankingPoints', () => {
  it('scores a film on its Overall, Rotten Tomatoes included', () => {
    // Metacritic and IMDb 70; 100% and 100% count as 88 and 84, so critics 79, audiences 77, Overall 78: 0.4 above the floor.
    expect(rankingPoints({ ...rec(1, [10], 70), rt: rt(100, 100) }, {}, new Map())).toBeCloseTo(1.4)
  })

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
    const out = rankForHousehold(items, { 12: [500], 10: [501] }, householdRatings([watch(500, { laura: 'up' }), watch(501, { laura: 'down' })]))
    expect(ids(out)).toEqual([3, 2, 1])
  })
  it('with no ratings, better-scored films move up', () => {
    expect(ids(rankForHousehold([rec(1, [10], 72), rec(2, [11], 95)], {}, new Map()))).toEqual([2, 1])
  })
})

describe('chooseSource', () => {
  const src = (m: WatchEntry['movie'], w: WatchEntry[]) => chooseSource(m, w, householdRatings(w), 'laura')
  const latest = watch(1).movie
  it('keeps the latest film unless you gave it 👎', () => {
    expect(src(latest, [watch(1, { brian: 'down' })])?.tmdbId).toBe(1)
  })
  it('after a 👎, uses your most recent ❤️, then 👍, then any film you didn’t 👎', () => {
    const h = [watch(1, { laura: 'down' }), watch(2, { laura: 'up' }), watch(3, { laura: 'love' })]
    expect(src(latest, h)?.tmdbId).toBe(3)
    expect(src(latest, h.slice(0, 2))?.tmdbId).toBe(2)
    expect(src(latest, [watch(1, { laura: 'down' }), watch(4)])?.tmdbId).toBe(4)
  })
  it('falls back to the latest film when everything is 👎', () => {
    expect(src(latest, [watch(1, { laura: 'down' })])?.tmdbId).toBe(1)
  })
})

describe('review fixes', () => {
  it('does not count the source film, and counts a film shared by two actors once', () => {
    const ratings = householdRatings([watch(100, { laura: 'love' }), watch(500, { laura: 'up' })])
    expect(rankingPoints(rec(1, [10, 11]), { 10: [100, 500], 11: [100, 500] }, ratings, 100)).toBe(2 + 1)
  })
  it('uses the latest real rating across viewings', () => {
    const r = householdRatings([watch(5, { laura: 'up' }, '2026-02-01T20:00:00Z'), watch(5, { laura: 'down' }, '2025-01-01T20:00:00Z'), watch(5, { laura: 'notWatched' }, '2026-03-01T20:00:00Z')])
    expect(r.get(5)).toEqual({ laura: 'up' })
  })
  it('parseActorFilms drops malformed data', () => {
    expect(parseActorFilms(null)).toEqual({})
    expect(parseActorFilms([1])).toEqual({})
    expect(parseActorFilms({ 1: 'x', 2: [3, 'y', 4] })).toEqual({ 2: [3, 4] })
  })
})

