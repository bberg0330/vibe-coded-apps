import { describe, it, expect, vi, beforeEach } from 'vitest'
import { resolveScores, syncRatings, type ScoreCache } from './ratings'
import { dueFilter } from './scoreCache'
import { omdbFailure } from '../../src/api/omdbParse'

const KEYS = { tmdbToken: 'tmdb-secret', omdbKey: 'omdb-secret' }
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const hit = (metascore: string, imdb = '7.7', year = '2000') =>
  ({ Response: 'True', Year: year, imdbRating: imdb, Metascore: metascore })

function memoryCache(seed: Record<number, { critic: number | null; audience: number | null }> = {}) {
  const cache = {
    get: vi.fn(async (ids: number[]) => new Map(ids.filter((id) => seed[id]).map((id) => [id, seed[id]]))),
    put: vi.fn(async () => undefined),
    markPending: vi.fn(async () => undefined),
    due: vi.fn(async () => [] as { tmdbId: number }[]),
  }
  return cache satisfies ScoreCache
}

/** TMDB details give every film `tt<id>`; OMDb answers by IMDb id via `omdb`. */
let fetchMock: ReturnType<typeof vi.fn>
function stub(omdb: (params: URLSearchParams) => unknown, tmdb: (id: string) => unknown = (id) => ({ imdb_id: `tt${id}`, release_date: '2000-01-01' })) {
  fetchMock = vi.fn(async (url: string) => {
    if (url.includes('omdbapi.com')) return ok(omdb(new URL(url).searchParams))
    const id = url.match(/\/movie\/(\d+)/)?.[1]
    if (id) return ok(tmdb(id))
    throw new Error(`unexpected ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
}
const omdbCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('omdbapi.com'))

beforeEach(() => vi.unstubAllGlobals())

describe('omdbFailure', () => {
  it.each([
    ['Movie not found!', 'not_found'],
    ['Incorrect IMDb ID.', 'not_found'],
    ['Error getting data.', 'not_found'],
    ['Request limit reached!', 'quota'],
    ['Invalid API key!', 'quota'],
    ['No API key provided.', 'quota'],
    ['Something went wrong.', 'transient'],
  ])('classifies "%s" as %s', (Error, kind) => {
    expect(omdbFailure({ Response: 'False', Error })).toBe(kind)
  })

  it('is null for a real answer', () => expect(omdbFailure({ Response: 'True' })).toBeNull())
})

describe('resolveScores', () => {
  it('looks films up by IMDb id and stores the answer with its id, year and release date', async () => {
    stub(() => hit('90%', '7.7', '1999'))
    const cache = memoryCache()

    const r = await resolveScores([{ tmdbId: 1585 }], KEYS, cache)

    expect(r.scores.get(1585)).toEqual({ critic: 90, audience: 77 })
    expect(omdbCalls()[0][0]).toContain('i=tt1585')
    expect(cache.put).toHaveBeenCalledWith(new Map([[1585, { critic: 90, audience: 77, imdbId: 'tt1585', year: 2000, released: '2000-01-01' }]]))
  })

  it('does not ask OMDb for films already in the cache', async () => {
    stub(() => hit('80%'))
    const cache = memoryCache({ 1: { critic: 50, audience: 60 } })

    const r = await resolveScores([{ tmdbId: 1 }, { tmdbId: 2 }], KEYS, cache)

    expect(r.scores.get(1)).toEqual({ critic: 50, audience: 60 })
    expect(omdbCalls()).toHaveLength(1)
  })

  it('stores a definitive "not found" as no rating', async () => {
    stub(() => ({ Response: 'False', Error: 'Incorrect IMDb ID.' }))
    const cache = memoryCache()

    const r = await resolveScores([{ tmdbId: 7 }], KEYS, cache)

    expect(r.scores.get(7)).toEqual({ critic: null, audience: null })
    expect(r.pending).toEqual([])
  })

  it('stops at "Request limit reached!", stores nothing as unrated, and queues the rest', async () => {
    // Regression: OMDb answers HTTP 200 when the quota is spent, and this used
    // to be cached as "no rating" for every film looked up after it.
    stub(() => ({ Response: 'False', Error: 'Request limit reached!' }))
    const cache = memoryCache()
    const films = Array.from({ length: 10 }, (_, i) => ({ tmdbId: i + 1 }))

    const r = await resolveScores(films, KEYS, cache, { concurrency: 1 })

    expect(r.quotaHit).toBe(true)
    expect(r.scores.size).toBe(0)
    expect(r.pending.sort((a, b) => a - b)).toEqual(films.map((f) => f.tmdbId))
    expect(omdbCalls()).toHaveLength(1)
    expect(cache.put).not.toHaveBeenCalled()
    expect(cache.markPending).toHaveBeenCalledTimes(1)
  })

  it('treats an OMDb 401 as quota too', async () => {
    fetchMock = vi.fn(async (url: string) =>
      url.includes('omdbapi.com') ? { ok: false, status: 401, json: async () => ({}) } : ok({ imdb_id: 'tt1' }))
    vi.stubGlobal('fetch', fetchMock)

    const r = await resolveScores([{ tmdbId: 1 }], KEYS)

    expect(r).toMatchObject({ quotaHit: true, pending: [1] })
  })

  it('leaves transient failures unanswered without stopping the batch', async () => {
    stub((p) => p.get('i') === 'tt1' ? { Response: 'False', Error: 'Something went wrong.' } : hit('70%'))
    const cache = memoryCache()

    const r = await resolveScores([{ tmdbId: 1 }, { tmdbId: 2 }], KEYS, cache)

    expect(r.pending).toEqual([1])
    expect(r.scores.get(2)).toEqual({ critic: 70, audience: 77 })
    expect(r.quotaHit).toBe(false)
  })

  describe('title fallback (TMDB has no IMDb id)', () => {
    const noImdb = () => ({ imdb_id: null })

    it('looks up by title and accepts a one-year drift', async () => {
      // Rushmore: TMDB says 1998, IMDb says 1999.
      stub(() => hit('90%', '7.7', '1999'), noImdb)
      const r = await resolveScores([{ tmdbId: 1585, title: 'Rushmore', year: 1998 }], KEYS)
      expect(omdbCalls()[0][0]).toContain('t=Rushmore')
      expect(r.scores.get(1585)?.critic).toBe(90)
    })

    it('rejects a title match more than a year off', async () => {
      stub(() => hit('85%', '8.2', '1982'), noImdb)
      const r = await resolveScores([{ tmdbId: 999, title: 'The Thing', year: 2011 }], KEYS)
      expect(r.scores.get(999)).toEqual({ critic: null, audience: null })
    })

    it('records "no rating" without asking OMDb when TMDB has neither an IMDb id nor a release date', async () => {
      // An unannounced film shares its title with an older one; with no year to check, a title hit can't be trusted.
      stub(() => hit('67', '6.7', '1985'), () => ({ imdb_id: null, title: 'Untitled', release_date: '' }))
      const cache = memoryCache()
      const r = await resolveScores([{ tmdbId: 1812442 }], KEYS, cache)
      expect(r.scores.get(1812442)).toEqual({ critic: null, audience: null })
      expect(r.pending).toEqual([])
      expect(omdbCalls()).toHaveLength(0)
      expect(cache.put).toHaveBeenCalledWith(new Map([[1812442, { critic: null, audience: null, imdbId: null, year: null, released: null }]]))
    })

    it('falls back to the caller\'s year when TMDB has no release date', async () => {
      stub(() => hit('81', '7.9', '2019'), () => ({ imdb_id: null, title: 'Parasite', release_date: '' }))
      const r = await resolveScores([{ tmdbId: 496243, title: 'Parasite', year: 2019 }], KEYS)
      expect(omdbCalls()[0][0]).toContain('t=Parasite')
      expect(r.scores.get(496243)).toEqual({ critic: 81, audience: 79 })
    })

    it('keeps a film queued when TMDB is unreachable and there is no year to check a title match against', async () => {
      fetchMock = vi.fn(async (url: string) =>
        url.includes('omdbapi.com') ? ok(hit('67', '6.7', '1985')) : { ok: false, status: 500, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchMock)
      const r = await resolveScores([{ tmdbId: 7, title: 'Untitled', year: null }], KEYS)
      expect(r.pending).toEqual([7])
      expect(omdbCalls()).toHaveLength(0)
    })

    it('still works when TMDB is unreachable', async () => {
      fetchMock = vi.fn(async (url: string) =>
        url.includes('omdbapi.com') ? ok(hit('73%', '7.2', '1980')) : { ok: false, status: 500, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchMock)
      const r = await resolveScores([{ tmdbId: 11123, title: 'Caddyshack', year: 1980 }], KEYS)
      expect(r.scores.get(11123)).toEqual({ critic: 73, audience: 72 })
    })
  })

  it('records "no rating" for a film TMDB no longer has, when there is no title to fall back on', async () => {
    fetchMock = vi.fn(async (url: string) =>
      url.includes('omdbapi.com') ? ok(hit('80%')) : { ok: false, status: 404, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    const cache = memoryCache()

    const r = await resolveScores([{ tmdbId: 1047807, year: null }], KEYS, cache)

    expect(r.scores.get(1047807)).toEqual({ critic: null, audience: null })
    expect(r.pending).toEqual([])
    expect(omdbCalls()).toHaveLength(0)
    expect(cache.put).toHaveBeenCalledWith(new Map([[1047807, { critic: null, audience: null, imdbId: null, year: null, released: null }]]))
  })

  it('keeps a film queued when TMDB fails for another reason and there is no title', async () => {
    fetchMock = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    vi.stubGlobal('fetch', fetchMock)

    const r = await resolveScores([{ tmdbId: 1 }], KEYS)

    expect(r.pending).toEqual([1])
  })

  it('stops starting lookups after the deadline', async () => {
    stub(() => hit('80%'))
    const r = await resolveScores([{ tmdbId: 1 }, { tmdbId: 2 }], KEYS, undefined, { deadline: Date.now() - 1 })
    expect(r.pending).toEqual([1, 2])
    expect(omdbCalls()).toHaveLength(0)
  })
})

describe('syncRatings', () => {
  it('re-checks due films without the cache read, within the budget', async () => {
    stub(() => hit('88%'))
    const cache = memoryCache({ 5: { critic: null, audience: null } })
    cache.due.mockResolvedValue([{ tmdbId: 5 }, { tmdbId: 6 }])

    const summary = await syncRatings(KEYS, cache, { budget: 2 })

    expect(cache.due).toHaveBeenCalledWith(2, expect.any(Date))
    expect(cache.get).not.toHaveBeenCalled()
    expect(summary).toEqual({ checked: 2, rated: 2, pending: 0, quotaHit: false, current: null, backfill: null })
  })
})

describe('dueFilter', () => {
  it('selects pending rows and stale films still settling, not old empty answers', () => {
    const f = dueFilter(new Date('2026-11-23T00:00:00Z'))
    expect(f).toContain('fetched_at.is.null')
    expect(f).not.toContain('critic.is.null')
    expect(f).toContain('and(released.gte.2026-08-25,fetched_at.lt.2026-11-16T00:00:00.000Z)')
    expect(f).toContain('and(released.is.null,year.gte.2025,fetched_at.lt.2026-11-16T00:00:00.000Z)')
    expect(f).toContain('and(released.is.null,year.is.null,fetched_at.lt.2026-11-16T00:00:00.000Z)')
  })
})

describe('syncRatings backfill', () => {
  /** Discover: `pages[year]` is that year's list of pages of TMDB ids. */
  function stubDiscover(pages: Record<number, number[][]>, current: Record<number, number[][]> = {}) {
    fetchMock = vi.fn(async (url: string) => {
      if (url.includes('omdbapi.com')) return ok(hit('75%'))
      if (url.includes('/discover/movie')) {
        const q = new URL(url).searchParams
        const list = (q.get('vote_count.gte') === '150' ? current : pages)[Number(q.get('primary_release_year'))] ?? []
        const page = Number(q.get('page'))
        return ok({
          page, total_pages: Math.max(list.length, 1),
          results: (list[page - 1] ?? []).map((id) => ({ id, title: `Film ${id}`, release_date: `${q.get('primary_release_year')}-05-01` })),
        })
      }
      const id = url.match(/\/movie\/(\d+)/)?.[1]
      return ok({ imdb_id: `tt${id}` })
    })
    vi.stubGlobal('fetch', fetchMock)
  }

  function memoryBackfill(known: number[] = [], start: { year: number; page: number } | null = null) {
    let cursor = start
    return {
      cursor: vi.fn(async () => cursor),
      saveCursor: vi.fn(async (c: { year: number; page: number }) => { cursor = c }),
      known: vi.fn(async (ids: number[]) => new Set(ids.filter((id) => known.includes(id)))),
      get current() { return cursor },
    }
  }

  const allDiscover = () => fetchMock.mock.calls.filter(([u]) => String(u).includes('/discover/movie')).map(([u]) => new URL(String(u)).searchParams)
  const discoverCalls = () => allDiscover().filter((q) => q.get('vote_count.gte') === '50')

  it('spends the budget left after re-checks on 2025 films we have never stored, most popular first', async () => {
    stubDiscover({ 2025: [[1, 2, 3]] })
    const cache = memoryCache()
    cache.due.mockResolvedValue([{ tmdbId: 99 }])
    const store = memoryBackfill([2])

    const summary = await syncRatings(KEYS, cache, { budget: 10, backfill: store })

    const q = discoverCalls()[0]
    expect(q.get('primary_release_year')).toBe('2025')
    expect(q.get('sort_by')).toBe('popularity.desc')
    expect(summary.backfill).toMatchObject({ added: 2, rated: 2, pending: 0 })
    expect(cache.put).toHaveBeenCalledWith(expect.objectContaining({ size: 2 }))
  })

  it('moves to the previous year once a year is exhausted, and remembers where it is', async () => {
    stubDiscover({ 2025: [[1]], 2024: [[2], [3]] })
    const store = memoryBackfill()

    await syncRatings(KEYS, memoryCache(), { budget: 2, backfill: store })

    expect(discoverCalls().map((q) => `${q.get('primary_release_year')}/${q.get('page')}`)).toEqual(['2025/1', '2024/1'])
    expect(store.current).toEqual({ year: 2024, page: 2 })
  })

  it('reads a page again next time when the budget runs out part-way through it', async () => {
    stubDiscover({ 2025: [[1, 2, 3], [4]] })
    const store = memoryBackfill()

    const summary = await syncRatings(KEYS, memoryCache(), { budget: 2, backfill: store })

    expect(summary.backfill?.added).toBe(2)
    expect(store.saveCursor).not.toHaveBeenCalled()
  })

  it('does no backfill when the re-checks use the whole budget or hit the quota', async () => {
    stubDiscover({ 2025: [[1]] })
    const cache = memoryCache()
    cache.due.mockResolvedValue([{ tmdbId: 7 }])

    await syncRatings(KEYS, cache, { budget: 1, backfill: memoryBackfill() })
    expect(discoverCalls()).toHaveLength(0)

    fetchMock.mockImplementation(async (url: string) =>
      url.includes('omdbapi.com') ? ok({ Response: 'False', Error: 'Request limit reached!' })
        : url.includes('/discover/movie') ? ok({ page: 1, total_pages: 1, results: [] })
        : ok({ imdb_id: 'tt7' }))
    await syncRatings(KEYS, cache, { budget: 10, backfill: memoryBackfill() })
    expect(discoverCalls()).toHaveLength(0)
  })

  describe('current year first', () => {
    const NOW = new Date('2026-11-24T09:17:00Z')

    it('rates this year\'s 150+ vote films we have never stored before anything else', async () => {
      stubDiscover({ 2025: [[9]] }, { 2026: [[1, 2], [3]] })
      const cache = memoryCache()
      cache.due.mockResolvedValue([{ tmdbId: 7 }])
      const store = memoryBackfill([2])

      const summary = await syncRatings(KEYS, cache, { budget: 3, backfill: store, now: NOW })

      const q = allDiscover()[0]
      expect(q.get('primary_release_year')).toBe('2026')
      expect(q.get('vote_count.gte')).toBe('150')
      expect(summary.current).toEqual({ added: 2, rated: 2, pending: 0 })
      expect(cache.due).toHaveBeenCalledWith(1, NOW)
      expect(summary.backfill).toBeNull()
    })

    it('stops for the night when OMDb runs out during the current year', async () => {
      stubDiscover({}, { 2026: [[1]] })
      fetchMock.mockImplementation(async (url: string) => {
        if (url.includes('omdbapi.com')) return ok({ Response: 'False', Error: 'Request limit reached!' })
        if (url.includes('/discover/movie')) return ok({ page: 1, total_pages: 1, results: [{ id: 1, title: 'A', release_date: '2026-02-01' }] })
        return ok({ imdb_id: 'tt1' })
      })
      const cache = memoryCache()

      const summary = await syncRatings(KEYS, cache, { budget: 5, backfill: memoryBackfill(), now: NOW })

      expect(summary.quotaHit).toBe(true)
      expect(cache.due).not.toHaveBeenCalled()
    })
  })
})
