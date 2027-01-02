import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  criticWeightFor, handleRewind, rankByRottenTomatoes, rankFilms, refreshRewind, rewindScore, rtScore, yearsToCheck,
  yearsReadyToSettle, REWIND_CONTENDERS, REWIND_RANKING_VERSION, REWIND_SIZE, YEARS_PER_RUN, type RewindFilm, type RewindScore, type RewindStore, type SavedExtras, type SavedYear,
} from './rewind'
import { rt } from '../../src/data/rtScores.testutil'
import type { ScoreData } from '../../src/data/scores'
import type { RtCounts } from './rottenTomatoes'
import type { FilmRef } from './ratings'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const NOW = new Date('2026-11-24T09:17:00Z')

/** What TMDB says about a film. Ids not listed get 8.0 from 900 votes. */
type Votes = { vote_average: number; vote_count: number }
/** Discover by year: `films[year]` is the year's rankable TMDB ids, served 20 a page. */
let fetchMock: ReturnType<typeof vi.fn>
function stubDiscover(films: Record<number, number[]>, votes: Record<number, Votes> = {}) {
  fetchMock = vi.fn(async (url: string) => {
    const q = new URL(url).searchParams
    const list = films[Number(q.get('primary_release_year'))] ?? []
    const page = Number(q.get('page'))
    return ok({
      page, total_pages: Math.max(Math.ceil(list.length / 20), 1),
      results: list.slice((page - 1) * 20, page * 20).map((id) => {
        const { vote_average, vote_count }: Votes = votes[id] ?? { vote_average: 8, vote_count: 900 }
        return { id, title: `Film ${id}`, poster_path: `/p${id}.jpg`, release_date: '2019-05-01', vote_average, vote_count, popularity: 50 }
      }),
    })
  })
  vi.stubGlobal('fetch', fetchMock)
}
const years = () => fetchMock.mock.calls.map(([u]) => new URL(String(u)).searchParams)

const current = (refreshAfter: Date | null = null): SavedYear => ({ refreshAfter, version: REWIND_RANKING_VERSION })

/**
 * `scoreOf(id)` is OMDb's answer for a film (with its Rotten Tomatoes scores, which a film needs to be listed), or
 * undefined while it is still unrated; `rtAnswered(id)` says whether Rotten Tomatoes has answered for it.
 */
function memoryStore(
  saved: Map<number, SavedYear> = new Map(),
  scoreOf: (id: number) => RewindScore | undefined = () => ({ critic: null, audience: null, rt: rt(80, 80) }),
  rtAnswered: (id: number) => boolean = () => true,
) {
  return {
    saved: vi.fn(async () => saved),
    save: vi.fn(async (_year: number, _films: RewindFilm[], _at: Date, _refresh: Date | null, _extras: SavedExtras) => undefined),
    rtAnswered: vi.fn(async (ids: number[]) => new Set(ids.filter(rtAnswered))),
    scores: vi.fn(async (ids: number[]) => new Map(ids.flatMap((id) => { const s = scoreOf(id); return s ? [[id, s] as const] : [] }))),
    queue: vi.fn(async (_films: FilmRef[]) => undefined),
  } satisfies RewindStore
}
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i)
const film = (tmdbId: number, voteAverage: number, voteCount: number): RewindFilm =>
  ({ tmdbId, title: `Film ${tmdbId}`, posterPath: null, releaseDate: null, voteAverage, voteCount, popularity: 1 })

beforeEach(() => vi.unstubAllGlobals())

describe('yearsToCheck', () => {
  it('starts with the current year, then past years the backfill has passed, newest first', () => {
    expect(yearsToCheck(new Map(), { year: 2022, page: 3 }, NOW)).toEqual([2026, 2025, 2024, 2023])
  })

  it('skips saved years, and the current year until its refresh date', () => {
    const saved = new Map([[2026, current(new Date('2026-11-30'))], [2025, current()]])
    expect(yearsToCheck(saved, { year: 2022, page: 1 }, NOW)).toEqual([2024, 2023])
    saved.set(2026, current(new Date('2026-11-20')))
    expect(yearsToCheck(saved, { year: 2022, page: 1 }, NOW)).toEqual([2026, 2024, 2023])
  })

  it('rebuilds years saved by an older ranking, newest first, current year included', () => {
    const old: SavedYear = { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }
    const saved = new Map([[2026, { ...old, refreshAfter: new Date('2026-11-30') }], [2025, old], [2024, current()], [2023, old]])
    expect(yearsToCheck(saved, { year: 2022, page: 1 }, NOW)).toEqual([2026, 2025, 2023])
  })

  it('includes last year once a new year starts, even one later than where the backfill began', () => {
    const old: SavedYear = { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }
    const saved = new Map(range(2002, 26).map((y) => [y, old] as const))
    expect(yearsToCheck(saved, { year: 2001, page: 1 }, new Date('2027-01-03T09:17:00Z'))).toEqual(range(2002, 26).reverse())
  })

  it(`checks at most ${YEARS_PER_RUN} past years a night, and every year once the backfill is done`, () => {
    expect(yearsToCheck(new Map(), null, NOW)).toEqual([2026, ...range(2026 - YEARS_PER_RUN, YEARS_PER_RUN).reverse()])
  })
})

describe('rewindScore', () => {
  it('prefers a film many people rated well over one a few hundred rated slightly higher', () => {
    expect(rewindScore(film(1, 7.6, 4000))).toBeGreaterThan(rewindScore(film(2, 8.4, 300)))
  })

  it('lets critics lift a film, and treats a missing critic score as neutral', () => {
    const f = film(1, 7.4, 1500)
    const loved = rewindScore(f, { critic: 95, audience: null })
    const panned = rewindScore(f, { critic: 40, audience: null })
    const unknown = rewindScore(f, { critic: null, audience: null })
    expect(loved).toBeGreaterThan(unknown)
    expect(unknown).toBeGreaterThan(panned)
    expect(rewindScore(f)).toBe(unknown)
  })

  it('averages IMDb\'s audience score with TMDB\'s when OMDb has one', () => {
    const f = film(1, 7, 2000)
    expect(rewindScore(f, { critic: null, audience: 90 })).toBeGreaterThan(rewindScore(f))
    expect(rewindScore(f, { critic: null, audience: 50 })).toBeLessThan(rewindScore(f))
  })

  it('averages TMDB, IMDb and the Popcornmeter (on IMDb’s scale) equally for the audience', () => {
    const f = film(1, 7, 1e9) // shrinkage negligible
    // At zero critic weight: 0.75 × audience + 0.25 × reach (100). Popcornmeter 100% counts as 84, 87% as 71.
    expect(rewindScore(f, { critic: null, audience: 80, rt: rt(null, 100) }, 0)).toBeCloseTo(0.75 * 78 + 25, 3)
    expect(rewindScore(f, { rt: rt(null, 87) }, 0)).toBeCloseTo(0.75 * 70.5 + 25, 3)
  })

  it('uses the critics blend, so the Tomatometer counts alongside Metacritic', () => {
    const f = film(1, 8, 1e9) // audience 80, reach 100
    // Full critic weight 0.2, audience 0.6, reach 0.2; 97% counts as 86, so the critics blend with 60 is 73.
    expect(rewindScore(f, { critic: 60, audience: null, rt: rt(97, null) })).toBeCloseTo(0.6 * 80 + 0.2 * 73 + 0.2 * 100, 3)
    expect(rewindScore(f, { critic: null, audience: null, rt: rt(97, null) })).toBeGreaterThan(rewindScore(f))
  })

  it('treats a film with no votes as the unproven film it is, not a NaN', () => {
    expect(Number.isFinite(rewindScore(film(1, 0, 0)))).toBe(true)
  })

  it('keeps the three weights summing to 1 at every critic weight along the ramp', () => {
    // A film that is perfect on every term scores 100 whatever the weights are.
    const perfect = film(1, 10, 1e9)
    for (const weight of [0, 0.05, 0.1, 0.15, 0.2]) {
      expect(rewindScore(perfect, { critic: 100, audience: 100 }, weight)).toBeCloseTo(100, 3)
    }
  })

  it('ignores the critic score at zero critic weight, and gives the freed weight to audience and reach 3:1', () => {
    const f = film(1, 8, 1e9) // so many votes that shrinkage is negligible: audience 80, reach 100
    expect(rewindScore(f, { critic: 95, audience: null }, 0)).toBe(rewindScore(f, { critic: 10, audience: null }, 0))
    expect(rewindScore(f, undefined, 0)).toBeCloseTo(0.75 * 80 + 0.25 * 100, 3)
  })
})

describe('criticWeightFor', () => {
  const films = range(1, 8).map((id) => film(id, 7, 1000))
  const withCritic = (n: number) => new Map<number, ScoreData>(films.slice(0, n).map((f) => [f.tmdbId, { critic: 80, audience: 70 }]))

  it('is full at a quarter of the films, half at an eighth, and none when no film has one', () => {
    expect(criticWeightFor(films, withCritic(2))).toBeCloseTo(0.2)
    expect(criticWeightFor(films, withCritic(1))).toBeCloseTo(0.1)
    expect(criticWeightFor(films, withCritic(0))).toBe(0)
  })

  it('never goes above the full weight, however many films have a critic score', () => {
    expect(criticWeightFor(films, withCritic(8))).toBeCloseTo(0.2)
  })

  it('counts a film with only a Tomatometer as having a critic score', () => {
    const scores = new Map<number, ScoreData>([[1, { critic: null, audience: 70, rt: rt(90, null) }], [2, { critic: null, audience: 70, rt: rt(null, 85) }]])
    expect(criticWeightFor(films, scores)).toBeCloseTo(0.1)
  })

  it('does not count films with an empty critic score or no OMDb answer, and handles an empty year', () => {
    const scores = new Map<number, ScoreData>([[1, { critic: null, audience: 70 }], [2, { critic: undefined }]])
    expect(criticWeightFor(films, scores)).toBe(0)
    expect(criticWeightFor([], new Map())).toBe(0)
  })
})

describe('rtScore', () => {
  const counts = (criticReviews: number | null, audienceRatings: number | null): RtCounts => ({ criticReviews, audienceRatings })
  const scored = (tm: number | null, pm: number | null, c: RtCounts | null = null): RewindScore => ({ critic: null, audience: null, rt: rt(tm, pm), rtCounts: c })

  it('is null for a film with no Tomatometer, whatever else it has and however many people rated it', () => {
    expect(rtScore(undefined)).toBeNull()
    expect(rtScore({ critic: 95, audience: 95 })).toBeNull()
    expect(rtScore(scored(null, null, counts(500, 5000)))).toBeNull()
    expect(rtScore(scored(null, 99, counts(null, 250000)))).toBeNull()
  })
  it('is close to the average of the two scores when plenty of people stand behind both', () => {
    const score = rtScore(scored(94, 96, counts(5000, 250000)))!
    expect(score).toBeGreaterThan(94.5)
    expect(score).toBeLessThan(95.5)
  })
  it('puts 93% from hundreds of reviews above 100% from a handful', () => {
    expect(rtScore(scored(93, 93, counts(400, 5000)))!).toBeGreaterThan(rtScore(scored(100, 100, counts(8, 50)))!)
  })
  it('uses the Tomatometer alone, shrunk by its own count, for a film with no Popcornmeter', () => {
    expect(rtScore(scored(90, null, counts(425, null)))!).toBeCloseTo((425 * 90 + 25 * 84) / 450, 5)
  })
  it('counts a Popcornmeter with no count ("Fewer than 50 Ratings") as a few ratings, so a poor one still pulls a film down', () => {
    const few = (pm: number) => rtScore(scored(90, pm, counts(100, null)))!
    expect(few(43)).toBeCloseTo(((100 * 90 + 25 * 84) / 125 + (25 * 43 + 100 * 81) / 125) / 2, 5)
    expect(few(43)).toBeLessThan(few(81))
  })
  it('takes a Tomatometer whose page has not been read for counts at the typical score, so a lone 100% cannot top a year', () => {
    expect(rtScore(scored(100, null))!).toBeCloseTo(84, 5)
    expect(rtScore(scored(100, null))!).toBeLessThan(rtScore(scored(93, 93, counts(400, 5000)))!)
  })
})

describe('rankByRottenTomatoes', () => {
  it('orders by Rotten Tomatoes best first, drops films without a critic score, and breaks ties by votes then id', () => {
    const films = [film(1, 8, 100), film(2, 8, 900), film(3, 8, 900), film(4, 9.9, 50000), film(5, 8, 500), film(6, 9.9, 50000)]
    const counts = { criticReviews: 300, audienceRatings: 5000 }
    const scores = new Map<number, RewindScore>([
      [1, { critic: null, audience: null, rt: rt(80, 80), rtCounts: counts }], [2, { critic: null, audience: null, rt: rt(80, 80), rtCounts: counts }],
      [3, { critic: null, audience: null, rt: rt(80, 80), rtCounts: counts }], [4, { critic: 99, audience: 99 }], [5, { critic: null, audience: null, rt: rt(95, 95), rtCounts: counts }],
      [6, { critic: 99, audience: 99, rt: rt(null, 99), rtCounts: { criticReviews: null, audienceRatings: 250000 } }],
    ])
    expect(rankByRottenTomatoes(films, scores).map((f) => f.tmdbId)).toEqual([5, 2, 3, 1])
  })
  it('lists a Rotten Tomatoes page once when two TMDB entries share it, keeping the film with more votes', () => {
    const films = [film(1, 8, 800), film(2, 8, 6000), film(3, 8, 100)]
    const same = { critic: null, audience: null, rt: rt(94, 96), rtPath: 'm/the_odyssey_2026' }
    const scores = new Map<number, RewindScore>([[1, same], [2, same], [3, { ...same, rtPath: 'm/other' }]])
    expect(rankByRottenTomatoes(films, scores).map((f) => f.tmdbId)).toEqual([2, 3])
  })
})

describe('rankFilms', () => {
  it('orders best first by the blended score, using OMDb scores for the films that have them', () => {
    const films = [film(1, 7.5, 2000), film(2, 7.5, 2000), film(3, 7.5, 2000)]
    const scores = new Map<number, ScoreData>([[3, { critic: 96, audience: 80 }], [2, { critic: 30, audience: 55 }]])
    expect(rankFilms(films, scores).map((f) => f.tmdbId)).toEqual([3, 1, 2])
  })

  describe('when few films in the year have a critic score', () => {
    // Film 2 rates lower than film 1 with audiences, but a critic gave it 99.
    // (At full critic weight it comes out ahead by about 2.8 points; at the 10%
    // coverage of the first test, behind by about 1.2.)
    const top = [film(1, 7.0, 2000), film(2, 6.4, 2000)]
    const filler = range(10, 18).map((id) => film(id, 5, 400))
    const order = (scores: Map<number, ScoreData>) => rankFilms([...top, ...filler], scores).map((f) => f.tmdbId).slice(0, 2)

    it('a lone critic score does not reorder the year', () => {
      expect(order(new Map([[2, { critic: 99, audience: null }]]))).toEqual([1, 2])
    })

    it('but once a quarter of the films have one, it does', () => {
      const scores = new Map<number, ScoreData>([[2, { critic: 99, audience: null }], ...filler.slice(0, 4).map((f) => [f.tmdbId, { critic: 40, audience: null }] as const)])
      expect(order(scores)).toEqual([2, 1])
    })
  })

  it('breaks ties by votes, then id, so the order never shuffles between runs', () => {
    const films = [film(5, 7, 1000), film(4, 7, 1000), film(6, 7, 1000)]
    expect(rankFilms(films, new Map()).map((f) => f.tmdbId)).toEqual([4, 5, 6])
  })

  it('does not change the films it is given', () => {
    const films = [film(2, 6, 500), film(1, 9, 5000)]
    rankFilms(films, new Map())
    expect(films.map((f) => f.tmdbId)).toEqual([2, 1])
  })
})

describe('refreshRewind', () => {
  it('saves the top 100 once every rankable film in the year has been checked', async () => {
    stubDiscover({ 2025: range(1, 120) })
    const store = memoryStore(new Map([[2026, current()]]))

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    const q = years()[0]
    expect(q.get('primary_release_year')).toBe('2025')
    // One floor for every year.
    expect(q.get('vote_count.gte')).toBe('150')
    // Feature films only: shorts and making-ofs are left out.
    expect(q.get('with_runtime.gte')).toBe('60')
    expect(years().map((p) => p.get('page'))).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(store.scores).toHaveBeenCalledWith(range(1, 120))
    const [year, films, , refreshAfter] = store.save.mock.calls[0]
    expect(year).toBe(2025)
    expect(films).toHaveLength(REWIND_SIZE)
    expect(films[0]).toEqual({ tmdbId: 1, title: 'Film 1', posterPath: '/p1.jpg', releaseDate: '2019-05-01', voteAverage: 8, voteCount: 900, popularity: 50 })
    expect(refreshAfter).toBeNull()
    expect(summary).toEqual({ saved: [2025], notReady: [], outOfTime: [] })
  })

  it('lists a year by Rotten Tomatoes alone, and keeps films without a score out of the list but in the pool to be looked up', async () => {
    stubDiscover({ 2025: [1, 2, 3, 4] }, {
      // Film 3 has the best TMDB rating and OMDb scores but no Rotten Tomatoes score, so it is not listed.
      3: { vote_average: 9, vote_count: 5000 },
    })
    const scores: Record<number, RewindScore> = {
      1: { critic: 60, audience: 60, rt: rt(80, 80), rtCounts: { criticReviews: 300, audienceRatings: 5000 } },
      2: { critic: 90, audience: 90, rt: rt(92, 90), rtCounts: { criticReviews: 300, audienceRatings: 5000 } },
      3: { critic: 95, audience: 95 },
      4: { critic: 70, audience: 70, rt: rt(null, null) },
    }
    const store = memoryStore(new Map([[2026, current()]]), (id) => scores[id])

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    const [, films, , , extras] = store.save.mock.calls[0]
    expect(films.map((f) => f.tmdbId)).toEqual([2, 1])
    expect(extras.contenders.map((f) => f.tmdbId).sort()).toEqual([3, 4])
  })

  it('does not swap a saved list for an empty one while Rotten Tomatoes has no score for any of the year\'s films', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(new Map([[2026, current()], [2025, { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }]]), () => ({ critic: 70, audience: 70 }))

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save).not.toHaveBeenCalled()
    expect(summary.notReady).toEqual([{ year: 2025, unchecked: 0 }])
  })

  it('saves a year with films but no Rotten Tomatoes scores yet as empty when it has no list, with every film kept as a contender', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(new Map([[2026, current()]]), () => ({ critic: 70, audience: 70 }), () => false)

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    const [, films, , , extras] = store.save.mock.calls[0]
    expect(films).toEqual([])
    expect(extras.contenders.map((f) => f.tmdbId)).toEqual(range(1, 5))
    expect(extras.rtSettled).toBe(false)
  })

  it('leaves a year for tomorrow while any of its rankable films is still unrated', async () => {
    stubDiscover({ 2025: range(1, 30) })
    const store = memoryStore(new Map([[2026, current()]]), (id) => (id === 17 ? undefined : { critic: null, audience: null }))

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save).not.toHaveBeenCalled()
    expect(summary.notReady).toEqual([{ year: 2025, unchecked: 1 }])
  })

  it('queues a year\'s unrated films for the sync, so the year cannot wait on them forever', async () => {
    stubDiscover({ 2025: range(1, 30) })
    const store = memoryStore(new Map([[2026, current()]]), (id) => (id === 17 || id === 23 ? undefined : { critic: null, audience: null }))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.queue).toHaveBeenCalledWith([{ tmdbId: 17, year: 2025 }, { tmdbId: 23, year: 2025 }])
  })

  it('carries on with the other years when queueing fails, and logs it', async () => {
    stubDiscover({ 2026: [1, 2], 2025: range(3, 3) })
    const store = memoryStore(new Map(), (id) => (id === 2 ? undefined : { critic: null, audience: null }))
    store.queue.mockRejectedValueOnce(new Error('supabase down'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(summary.notReady).toEqual([{ year: 2026, unchecked: 1 }])
    expect(summary.saved).toEqual([2025])
    expect(log).toHaveBeenCalledWith('rewind: could not queue unrated films', 2026, expect.any(Error))
    log.mockRestore()
  })

  it('queues nothing for a year that is ready', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(new Map([[2026, current()]]))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.queue).not.toHaveBeenCalled()
  })

  it('rebuilds a year saved by an older ranking', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(new Map([[2026, current()], [2025, { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }]]))

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(summary.saved).toEqual([2025])
  })

  it('keeps an out-of-date list when its replacement is not ready, so the year never goes back to locked', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(
      new Map([[2026, current()], [2025, { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }]]),
      (id) => (id === 3 ? undefined : { critic: null, audience: null }),
    )

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    // Nothing is saved or cleared: the old row stays, and tomorrow tries again.
    expect(store.save).not.toHaveBeenCalled()
    expect(summary.notReady).toEqual([{ year: 2025, unchecked: 1 }])
  })

  it('does not replace a list we already have with an empty one', async () => {
    stubDiscover({})
    const store = memoryStore(new Map([[2026, current()], [2025, { refreshAfter: null, version: REWIND_RANKING_VERSION - 1 }]]))

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save).not.toHaveBeenCalledWith(2025, expect.anything(), expect.anything(), expect.anything(), expect.anything())
    expect(summary.notReady).toEqual([{ year: 2025, unchecked: 0 }])
  })

  it('gives the current year a refresh date a week out', async () => {
    stubDiscover({ 2026: range(1, 5) })
    const store = memoryStore(new Map([[2025, current()]]))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save).toHaveBeenCalledWith(2026, expect.any(Array), NOW, new Date('2026-12-01T09:17:00Z'), { contenders: [], rtSettled: false })
  })

  it('saves a year with no rankable films as empty, so it stops taking a slot', async () => {
    stubDiscover({})
    const store = memoryStore(new Map([[2026, current()]]))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save).toHaveBeenCalledWith(2025, [], NOW, null, { contenders: [], rtSettled: true })
  })

  it(`keeps the next films down to rank ${REWIND_CONTENDERS} as contenders, and marks a past year settled once Rotten Tomatoes has answered for all of them`, async () => {
    stubDiscover({ 2025: range(1, 320) })
    const store = memoryStore(new Map([[2026, current()]]))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    const [, films, , , extras] = store.save.mock.calls[0]
    expect(films.map((f) => f.tmdbId)).toEqual(range(1, REWIND_SIZE))
    expect(extras.contenders.map((f) => f.tmdbId)).toEqual(range(REWIND_SIZE + 1, REWIND_CONTENDERS - REWIND_SIZE))
    expect(extras.rtSettled).toBe(true)
    // Only the top 300 need answers; film 320 isn't asked about.
    expect(store.rtAnswered).toHaveBeenCalledWith(range(1, REWIND_CONTENDERS))
  })

  it('leaves a past year unsettled while any of its top films lacks a Rotten Tomatoes answer', async () => {
    stubDiscover({ 2025: range(1, 150) })
    const store = memoryStore(new Map([[2026, current()]]), undefined, (id) => id !== 140)

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(store.save.mock.calls[0][4].rtSettled).toBe(false)
  })

  it('re-ranks a past year once Rotten Tomatoes has answered for all its top films, and leaves the others', async () => {
    stubDiscover({ 2024: range(1, 5), 2023: range(6, 5) })
    const store = memoryStore(new Map([
      [2026, current()], [2025, current()],
      [2024, { ...current(), unsettledIds: range(1, 5) }],
      // Film 6 is still waiting for an answer.
      [2023, { ...current(), unsettledIds: range(6, 5) }],
    ]), undefined, (id) => id !== 6)

    // The backfill has only reached 2023, so no older year is built tonight.
    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2022, page: 1 }, now: NOW })

    expect(summary.saved).toEqual([2024])
    expect(store.save.mock.calls[0][4].rtSettled).toBe(true)
  })

  it('settles a re-ranked year even if the new ranking lifts a film Rotten Tomatoes has not answered for into its top', async () => {
    // Film 9 wasn't in the saved top; it has no answer yet.
    stubDiscover({ 2024: range(1, 9) })
    const store = memoryStore(new Map([[2026, current()], [2025, current()], [2023, current()], [2024, { ...current(), unsettledIds: range(1, 8) }]]), undefined, (id) => id !== 9)

    await refreshRewind('tmdb', store, { cursor: { year: 2022, page: 1 }, now: NOW })

    expect(store.save.mock.calls[0][0]).toBe(2024)
    expect(store.save.mock.calls[0][4].rtSettled).toBe(true)
  })

  it('still saves a past year, as unsettled, when the Rotten Tomatoes check fails, and logs it', async () => {
    stubDiscover({ 2025: range(1, 5) })
    const store = memoryStore(new Map([[2026, current()]]))
    store.rtAnswered.mockRejectedValueOnce(new Error('table down'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(summary.saved).toEqual([2025])
    expect(store.save.mock.calls[0][4].rtSettled).toBe(false)
    expect(log).toHaveBeenCalledWith('rewind: could not check Rotten Tomatoes answers', 2025, 'table down')
    log.mockRestore()
  })

  it('keeps an audience-only film out of the list but in the pool, so it is still looked up', async () => {
    stubDiscover({ 2025: [1, 2] })
    const store = memoryStore(new Map([[2026, current()]]), (id) => ({ critic: null, audience: null, rt: id === 1 ? rt(80, 80) : rt(null, 99) }))

    await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    const [, films, , , extras] = store.save.mock.calls[0]
    expect(films.map((f) => f.tmdbId)).toEqual([1])
    expect(extras.contenders.map((f) => f.tmdbId)).toEqual([2])
  })

  it('carries on with the other years when one fails, and logs it', async () => {
    stubDiscover({ 2026: [1], 2025: [2] })
    const store = memoryStore()
    store.save.mockRejectedValueOnce(new Error('supabase down'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2024, page: 1 }, now: NOW })

    expect(summary.saved).toEqual([2025])
    expect(log).toHaveBeenCalledWith('rewind: could not rebuild year', 2026, 'supabase down')
    log.mockRestore()
  })

  it('stops starting years after the deadline, and says which ones wait for tomorrow', async () => {
    stubDiscover({ 2026: [1] })
    const store = memoryStore()

    const summary = await refreshRewind('tmdb', store, { cursor: { year: 2023, page: 1 }, now: NOW, deadline: Date.now() - 1 })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(summary).toEqual({ saved: [], notReady: [], outOfTime: [2026, 2025, 2024] })
  })
})

describe('yearsReadyToSettle', () => {
  const unsettled = (ids: number[]): SavedYear => ({ ...current(), unsettledIds: ids })

  it('skips the current year, settled years and years waiting for a rebuild', async () => {
    const store = memoryStore(new Map(), undefined, () => true)
    const saved = new Map<number, SavedYear>([
      [2026, unsettled([1])], [2025, current()], [2024, { ...unsettled([2]), version: REWIND_RANKING_VERSION - 1 }], [2023, unsettled([3])],
    ])
    expect(await yearsReadyToSettle(store, saved, NOW)).toEqual([2023])
  })

  it(`takes at most ${YEARS_PER_RUN} a night, newest first`, async () => {
    const store = memoryStore(new Map(), undefined, () => true)
    const saved = new Map(range(2025 - YEARS_PER_RUN, YEARS_PER_RUN + 1).map((y) => [y, unsettled([y])] as const))
    expect(await yearsReadyToSettle(store, saved, NOW)).toEqual(range(2026 - YEARS_PER_RUN, YEARS_PER_RUN).reverse())
  })

  it('logs a failed check and lets the night go on', async () => {
    const store = memoryStore()
    store.rtAnswered.mockRejectedValueOnce(new Error('table down'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await yearsReadyToSettle(store, new Map([[2020, unsettled([1])]]), NOW)).toEqual([])
    expect(log).toHaveBeenCalledWith('rewind: could not check Rotten Tomatoes answers', 2020, 'table down')
    log.mockRestore()
  })
})

describe('handleRewind', () => {
  const films = range(1, 3).map((id) => film(id, 8, 900))
  const reader = {
    years: vi.fn(async () => [{ year: 2025, ids: [1, 2, 3], formerIds: [9] }]),
    year: vi.fn(async (y: number) => (y === 2025 ? { films, formerIds: [9] } : y === 1951 ? { films: [], formerIds: [] } : null)),
  }

  it('lists saved years and serves a saved year', async () => {
    expect(await handleRewind({}, 'tmdb', reader, NOW)).toMatchObject({ status: 200, body: { years: [{ year: 2025, ids: [1, 2, 3], formerIds: [9] }] } })
    expect(await handleRewind({ year: '2025' }, 'tmdb', reader, NOW)).toMatchObject({ status: 200, body: { year: 2025, films, formerIds: [9] } })
    // A saved year with nothing rankable is an empty list, not locked.
    expect(await handleRewind({ year: '1951' }, 'tmdb', reader, NOW)).toMatchObject({ status: 200, body: { films: [] } })
  })

  it('answers 404 locked for a year that is not ready, and 400 for nonsense', async () => {
    expect(await handleRewind({ year: '1987' }, 'tmdb', reader, NOW)).toEqual({ status: 404, body: { locked: true } })
    expect((await handleRewind({ year: '2099' }, 'tmdb', reader, NOW)).status).toBe(400)
    expect((await handleRewind({ year: 'abc' }, 'tmdb', reader, NOW)).status).toBe(400)
  })

  it('ranks live from TMDB when there are no saved lists (local dev)', async () => {
    stubDiscover({ 2026: range(1, 120) })
    const res = await handleRewind({ year: '2026' }, 'tmdb', undefined, NOW)
    expect((res.body as { films: unknown[] }).films).toHaveLength(REWIND_SIZE)
  })
})
