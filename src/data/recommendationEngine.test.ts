import { describe, it, expect, vi, beforeEach } from 'vitest'
import { buildRecommendations, type EngineDeps } from './recommendationEngine'
import type { ScoreData } from './scores'
import { rt } from './rtScores.testutil'
import type { CastMember, Movie } from '../types'

const movie = (tmdbId: number, popularity = 10): Movie => ({
  tmdbId, title: `Movie ${tmdbId}`, year: 2000, posterPath: null, popularity,
  tomatometer: null, popcornmeter: null, availability: { streaming: [], rent: [] },
  overview: null,
})

const castMember = (tmdbId: number, order: number): CastMember => ({
  tmdbId, name: `Actor ${tmdbId}`, character: 'Someone', profilePath: null, order,
})

const SOURCE = 100

let deps: EngineDeps & {
  getCredits: ReturnType<typeof vi.fn>
  getFilmography: ReturnType<typeof vi.fn>
  getScores: ReturnType<typeof vi.fn>
  getRuntime: ReturnType<typeof vi.fn>
  getSimilar: ReturnType<typeof vi.fn>
}

/** Scores by tmdbId; films not listed have none. */
const scoresById = (byId: Record<number, ScoreData>) =>
  deps.getScores.mockImplementation(async (movies: Movie[]) =>
    new Map(movies.filter((m) => byId[m.tmdbId]).map((m) => [m.tmdbId, byId[m.tmdbId]])))

const build = (limit = 12, exclude?: Set<number>) =>
  buildRecommendations(SOURCE, deps, { limit, exclude, now: new Date('2026-09-29') })

beforeEach(() => {
  deps = {
    getCredits: vi.fn().mockResolvedValue([castMember(1, 0)]),
    getFilmography: vi.fn().mockResolvedValue([]),
    // Comfortably above the floor, so tests about ranking and exclusion aren't affected by it.
    getScores: vi.fn(async (movies: Movie[]) =>
      new Map(movies.map((m) => [m.tmdbId, { critic: 80, audience: 80 }]))),
    getRuntime: vi.fn().mockResolvedValue(100),
    getSimilar: vi.fn().mockResolvedValue([]),
  }
})

describe('buildRecommendations — candidates and ranking', () => {
  it('excludes the source film and any passed-in exclusions', async () => {
    deps.getFilmography.mockResolvedValue([movie(SOURCE), movie(200), movie(201)])

    const result = await build(12, new Set([200]))

    expect(result.map((m) => m.tmdbId)).toEqual([201])
  })

  it('dedupes films that appear in overlapping actor filmographies', async () => {
    deps.getCredits.mockResolvedValue([castMember(1, 0), castMember(2, 1)])
    deps.getFilmography.mockImplementation(async (personId: number) =>
      personId === 1 ? [movie(300, 50), movie(301, 40)] : [movie(300, 50), movie(302, 30)])

    const result = await build()

    expect(result.map((m) => m.tmdbId).sort()).toEqual([300, 301, 302])
  })

  it('takes only the top 8 billed cast members', async () => {
    deps.getCredits.mockResolvedValue(Array.from({ length: 11 }, (_, i) => castMember(i + 1, i)))

    await build()

    expect(deps.getFilmography.mock.calls.map((c) => c[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('scores older films hardly anyone has voted for last, so they only fill leftover places', async () => {
    const wellKnown = Array.from({ length: 71 }, (_, i) => ({ ...movie(5000 + i, 100 - i), voteCount: 50 }))
    deps.getFilmography.mockResolvedValue([
      { ...movie(900, 500), voteCount: 49 },
      { ...movie(901, 400), voteCount: 49 },
      { ...movie(902, 300), voteCount: 0, year: 2025 }, // last year's: its votes are still coming in
      ...wellKnown,
    ])

    // The pool holds 72: 902 and the well-known films fill it.
    expect((await build(72)).map((m) => m.tmdbId)).toEqual([902, ...wellKnown.map((m) => m.tmdbId)])

    deps.getFilmography.mockResolvedValue([{ ...movie(900, 500), voteCount: 49 }, wellKnown[0]])
    expect((await build()).map((m) => m.tmdbId)).toEqual([5000, 900])
  })

  it('caps results at the limit', async () => {
    deps.getFilmography.mockResolvedValue(Array.from({ length: 30 }, (_, i) => movie(400 + i, i)))

    expect(await build(12)).toHaveLength(12)
    expect(await build(24)).toHaveLength(24)
  })

  it('ranks a single actor\'s films by popularity descending', async () => {
    deps.getFilmography.mockResolvedValue([movie(500, 10), movie(501, 90), movie(502, 50)])

    expect((await build()).map((m) => m.tmdbId)).toEqual([501, 502, 500])
  })

  it('ranks films sharing more of the cast above more popular ones', async () => {
    deps.getCredits.mockResolvedValue([castMember(1, 0), castMember(2, 1)])
    deps.getFilmography.mockImplementation(async (personId: number) =>
      personId === 1 ? [movie(600, 5), movie(601, 900)] : [movie(600, 5)])

    const result = await build()

    expect(result.map((m) => m.tmdbId)).toEqual([600, 601])
    expect(result[0].viaActors.map((a) => a.tmdbId)).toEqual([1, 2])
  })

  it('prefers films from the higher-billed actor when overlap is equal', async () => {
    deps.getCredits.mockResolvedValue([castMember(1, 0), castMember(2, 1)])
    deps.getFilmography.mockImplementation(async (personId: number) =>
      personId === 1 ? [movie(700, 10)] : [movie(701, 20)])

    expect((await build()).map((m) => m.tmdbId)).toEqual([700, 701])
  })

  it('takes turns between actors instead of letting the lead fill the row', async () => {
    deps.getCredits.mockResolvedValue([castMember(1, 0), castMember(2, 1), castMember(3, 2)])
    deps.getFilmography.mockImplementation(async (personId: number) => {
      if (personId === 1) return Array.from({ length: 10 }, (_, i) => movie(1100 + i, 500 - i))
      if (personId === 2) return [movie(1200, 20), movie(1201, 10)]
      return [movie(1300, 5)]
    })

    const result = await build(6)

    expect(result.map((m) => m.tmdbId)).toEqual([1100, 1200, 1300, 1101, 1201, 1102])
  })

  it('still puts films with several of the cast ahead of the turn-taking', async () => {
    deps.getCredits.mockResolvedValue([castMember(1, 0), castMember(2, 1)])
    deps.getFilmography.mockImplementation(async (personId: number) =>
      personId === 1 ? [movie(1400, 900), movie(1401, 1)] : [movie(1401, 1), movie(1402, 50)])

    expect((await build()).map((m) => m.tmdbId)).toEqual([1401, 1400, 1402])
  })

  it('drops films with no release year or a future one', async () => {
    deps.getFilmography.mockResolvedValue([
      { ...movie(800), year: null }, { ...movie(801), year: 2027 }, { ...movie(802), year: 2026 },
    ])

    expect((await build()).map((m) => m.tmdbId)).toEqual([802])
  })
})

describe('buildRecommendations — score floor', () => {
  it('drops films whose critic and audience scores average below 70', async () => {
    deps.getFilmography.mockResolvedValue([movie(900, 90), movie(901, 10)])
    scoresById({ 900: { critic: 38, audience: 52 }, 901: { critic: 72, audience: 70 } })

    expect((await build()).map((m) => m.tmdbId)).toEqual([901])
  })

  it('returns items with both scores filled in', async () => {
    deps.getFilmography.mockResolvedValue([movie(900)])
    scoresById({ 900: { critic: 93, audience: 79 } })

    expect((await build())[0]).toMatchObject({ tomatometer: 93, popcornmeter: 79 })
  })

  it('judges a film on its one score when the other is missing', async () => {
    deps.getFilmography.mockResolvedValue([movie(900), movie(901)])
    scoresById({ 900: { critic: 95, audience: null }, 901: { critic: 60, audience: null } })

    expect((await build()).map((m) => m.tmdbId)).toEqual([900])
  })

  it('drops a film hardly anyone has voted on when IMDb is its only score', async () => {
    deps.getFilmography.mockResolvedValue([
      { ...movie(900), voteCount: 4 }, // "8" (2012), a filmed play reading
      { ...movie(901), voteCount: 50 },
      { ...movie(902), voteCount: 4 },
      { ...movie(903), voteCount: 4 },
      { ...movie(904), voteCount: 4, year: 2026 },
      { ...movie(905), voteCount: 4, year: 2012 }, // "How to Clean a Cast Iron Pan"
    ])
    scoresById({
      900: { critic: null, audience: 80, rt: null },
      901: { critic: null, audience: 80, rt: null },
      // Metacritic or Rotten Tomatoes vouches for a film TMDB's voters haven't reached.
      902: { critic: 80, audience: 80, rt: null },
      903: { critic: null, audience: 80, rt: rt(null, 96) },
      // Rotten Tomatoes hasn't answered: a new release may yet get a score there, an old film had its chance.
      904: { critic: null, audience: 80 },
      905: { critic: null, audience: 80 },
    })

    // 904 is new, so it isn't sent to the back with the older films.
    expect((await build()).map((m) => m.tmdbId)).toEqual([901, 904, 902, 903])
  })

  it('leaves out shorts, asking for the runtime only of films no critic has scored', async () => {
    const voted = (id: number) => ({ ...movie(id), voteCount: 54 })
    deps.getFilmography.mockResolvedValue([voted(900), voted(901), voted(902), voted(903), voted(904), voted(905)])
    scoresById({
      900: { critic: null, audience: 80 }, // "The Web" (2013), 3 minutes
      901: { critic: null, audience: 80 },
      902: { critic: null, audience: 80 }, // runtime not on TMDB
      903: { critic: null, audience: 80 }, // lookup fails
      904: { critic: 80, audience: 80 },
      905: { critic: null, audience: 80, rt: rt(95, null) },
    })
    const runtimes: Record<number, number | null> = { 900: 3, 901: 40, 902: null }
    deps.getRuntime.mockImplementation(async (id: number) => {
      if (!(id in runtimes)) throw new Error('TMDB down')
      return runtimes[id]
    })

    expect((await build()).map((m) => m.tmdbId)).toEqual([901, 902, 903, 904, 905])
    expect(deps.getRuntime.mock.calls.map(([id]) => id)).toEqual([900, 901, 902, 903])
  })

  it('falls back to the TMDB vote average when IMDb has no rating', async () => {
    deps.getFilmography.mockResolvedValue([
      { ...movie(900), voteAverage: 7.8, voteCount: 500 },
      { ...movie(901), voteAverage: 9.5, voteCount: 3 },
    ])
    scoresById({})

    const result = await build()

    expect(result.map((m) => m.tmdbId)).toEqual([900])
    expect(result[0].popcornmeter).toBe(78)
  })

  it('counts Rotten Tomatoes in the Overall score, lifting some films over the floor and others under it', async () => {
    deps.getFilmography.mockResolvedValue([movie(900, 90), movie(901, 10)])
    scoresById({
      // Metacritic and IMDb alone are 66; 97% and 96% count as 86 and 79, so the Overall is 74.25.
      900: { critic: 66, audience: 66, rt: rt(97, 96) },
      // 72 and 72 alone would pass; 37% and 41% count as 43 and 58, so the Overall is 61.25.
      901: { critic: 72, audience: 72, rt: rt(37, 41) },
    })

    const result = await build()

    expect(result.map((m) => m.tmdbId)).toEqual([900])
    expect(result[0].rt).toMatchObject({ tomatometer: 97, popcornmeter: 96 })
  })

  it('passes a film on Rotten Tomatoes alone', async () => {
    deps.getFilmography.mockResolvedValue([movie(900)])
    // 97% and 96% count as 86 and 79.
    scoresById({ 900: { rt: rt(97, 96) } })

    expect((await build()).map((m) => m.tmdbId)).toEqual([900])
  })

  it('skips the TMDB stand-in when the Popcornmeter has an audience score', async () => {
    deps.getFilmography.mockResolvedValue([{ ...movie(900), voteAverage: 9, voteCount: 500 }])
    // Critics 80; the audience is the Popcornmeter's 41% (58 on IMDb's scale), not TMDB's 90, so the Overall is 69.
    scoresById({ 900: { critic: 80, audience: null, rt: rt(null, 41) } })

    expect(await build()).toEqual([])
  })

  it('treats a failed score lookup as no scores rather than failing the list', async () => {
    deps.getFilmography.mockResolvedValue([{ ...movie(900), voteAverage: 8, voteCount: 500 }, movie(901)])
    deps.getScores.mockRejectedValue(new Error('OMDb down'))

    expect((await build()).map((m) => m.tmdbId)).toEqual([900])
  })

  it('backfills from lower-ranked candidates when top ones fail the floor', async () => {
    const films = Array.from({ length: 20 }, (_, i) => movie(1000 + i, 100 - i))
    deps.getFilmography.mockResolvedValue(films)
    scoresById(Object.fromEntries(films.map((f, i) =>
      [f.tmdbId, i < 5 ? { critic: 30, audience: 40 } : { critic: 80, audience: 80 }])))

    const result = await build()

    expect(result).toHaveLength(12)
    expect(result[0].tmdbId).toBe(1005)
  })
})

describe('buildRecommendations — batched score lookups', () => {
  const scoredCount = () => deps.getScores.mock.calls.reduce((n, [movies]) => n + movies.length, 0)

  it('stops fetching scores once enough films clear the floor', async () => {
    deps.getFilmography.mockResolvedValue(Array.from({ length: 72 }, (_, i) => movie(2000 + i, 100 - i)))

    expect(await build(24)).toHaveLength(24)
    expect(scoredCount()).toBe(24)
  })

  it('fetches the next batch only when the first leaves the list short', async () => {
    const films = Array.from({ length: 72 }, (_, i) => movie(3000 + i, 100 - i))
    deps.getFilmography.mockResolvedValue(films)
    scoresById(Object.fromEntries(films.map((f, i) =>
      [f.tmdbId, i % 2 === 0 ? { critic: 80, audience: 80 } : { critic: 30, audience: 30 }])))

    const result = await build(24)

    expect(result.map((m) => m.tmdbId)).toEqual(films.filter((_, i) => i % 2 === 0).slice(0, 24).map((f) => f.tmdbId))
    expect(scoredCount()).toBe(48)
  })

  it('leaves little-known films unscored once enough better-known ones pass', async () => {
    const films = (wellKnown: number) => [
      ...Array.from({ length: wellKnown }, (_, i) => ({ ...movie(6000 + i, 100 - i), voteCount: 50 })),
      ...Array.from({ length: 72 - wellKnown }, (_, i) => ({ ...movie(7000 + i, 500), voteCount: 3 })),
    ]
    deps.getFilmography.mockResolvedValue(films(48))
    expect(await build(60)).toHaveLength(48)
    expect(scoredCount()).toBe(48)

    deps.getScores.mockClear()
    deps.getFilmography.mockResolvedValue(films(24))
    expect(await build(60)).toHaveLength(48)
    expect(scoredCount()).toBe(48)
  })

  it('never looks up more than the 72 best-ranked candidates', async () => {
    deps.getFilmography.mockResolvedValue(Array.from({ length: 90 }, (_, i) => movie(4000 + i, 100 - i)))
    scoresById({})

    expect(await build(12)).toEqual([])
    expect(scoredCount()).toBe(72)
  })
})

describe('buildRecommendations — similar films when the cast leaves the list short', () => {
  const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => movie(from + i, 1000 - i))

  it('adds them after the cast matches, with no actors to credit', async () => {
    deps.getFilmography.mockResolvedValue([movie(200)])
    deps.getSimilar.mockResolvedValue([movie(700, 1), movie(701, 99)])

    const result = await build()

    expect(deps.getSimilar).toHaveBeenCalledWith(SOURCE)
    expect(result.map((m) => [m.tmdbId, m.viaActors.length])).toEqual([[200, 1], [700, 0], [701, 0]])
  })

  it('does not ask for them when the cast already gives enough', async () => {
    deps.getFilmography.mockResolvedValue(many(5000, 30))

    expect(await build(40)).toHaveLength(30)
    expect(deps.getSimilar).not.toHaveBeenCalled()
  })

  it('stops scoring them at 30 films in all, keeping any already scored', async () => {
    deps.getFilmography.mockResolvedValue(many(5000, 23))
    deps.getSimilar.mockResolvedValue(many(7000, 40))

    // One batch of each: 23 cast matches and 24 similar films, cut to the limit.
    expect(await build(40)).toHaveLength(40)
    expect(deps.getScores).toHaveBeenCalledTimes(2)
  })

  it('holds them to the same rules: score, release year, exclusions, runtime and votes', async () => {
    deps.getRuntime.mockImplementation(async (id: number) => (id === 705 ? 20 : 100))
    deps.getSimilar.mockResolvedValue([
      movie(SOURCE), movie(700), movie(701), { ...movie(702), year: null }, { ...movie(703), year: 2027 },
      { ...movie(704), voteCount: 3 }, { ...movie(705), voteCount: 500 }, { ...movie(706), voteCount: 500 },
    ])
    scoresById({
      [SOURCE]: { critic: 90, audience: 90 }, 700: { critic: 90, audience: 90 }, 701: { critic: 60, audience: 60 },
      702: { critic: 90, audience: 90 }, 703: { critic: 90, audience: 90 },
      704: { critic: null, audience: 90 }, 705: { critic: null, audience: 90 }, 706: { critic: null, audience: 90 },
    })

    expect((await build(12, new Set([700]))).map((m) => m.tmdbId)).toEqual([706])
  })

  it('never scores a film twice, and credits the actors of one the cast lookups did not reach', async () => {
    const films = many(5000, 73)
    deps.getFilmography.mockResolvedValue(films)
    deps.getSimilar.mockResolvedValue([films[0], films[72], movie(700)])
    scoresById({ 5072: { critic: 90, audience: 90 }, 700: { critic: 90, audience: 90 } })

    const result = await build()

    expect(result.map((m) => [m.tmdbId, m.viaActors.length])).toEqual([[5072, 1], [700, 0]])
    const looked = deps.getScores.mock.calls.flatMap(([batch]) => (batch as Movie[]).map((m) => m.tmdbId))
    expect(new Set(looked).size).toBe(looked.length)
  })
})
