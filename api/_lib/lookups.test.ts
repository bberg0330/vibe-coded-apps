import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  handleTmdb, handleOmdb, handleRecommendations, handleRt, isAllowedTmdbPath,
  SHARED_CACHE, SHARED_LIST_SIZE, PARTIAL_LIST_CACHE, RECOMMENDATION_RT_LOOKUPS, type ScoreCache,
} from './lookups'

const KEYS = { tmdbToken: 'tmdb-secret', omdbKey: 'omdb-secret' }

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

describe('isAllowedTmdbPath', () => {
  it.each([
    '/search/movie', '/discover/movie', '/movie/1585', '/movie/1585/credits',
    '/movie/1585/watch/providers', '/person/1532', '/person/1532/movie_credits',
  ])('allows %s', (path) => expect(isAllowedTmdbPath(path)).toBe(true))

  it.each([
    '/account', '/movie/1585/reviews', '/movie/abc', '/person/1/../../account', '//evil.example/x', '',
  ])('refuses %s', (path) => expect(isAllowedTmdbPath(path)).toBe(false))
})

describe('handleTmdb', () => {
  it('forwards an allowed path with the server token and a shared cache header', async () => {
    fetchMock.mockResolvedValue(ok({ results: [] }))

    const result = await handleTmdb('/search/movie', { query: 'dune' }, KEYS)

    expect(result).toEqual({ status: 200, body: { results: [] }, cacheControl: SHARED_CACHE })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/^https:\/\/api\.themoviedb\.org\/3\/search\/movie\?/)
    expect(url).toContain('query=dune')
    expect(init.headers.Authorization).toBe('Bearer tmdb-secret')
  })

  it('refuses paths the app does not use, without calling TMDB', async () => {
    const result = await handleTmdb('/account', {}, KEYS)

    expect(result.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('answers 503 missing_key when the token is unset', async () => {
    const result = await handleTmdb('/search/movie', {}, {})

    expect(result).toEqual({ status: 503, body: { error: 'missing_key', which: 'TMDB' } })
  })

  it('passes TMDB errors through without a cache header', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) })

    const result = await handleTmdb('/movie/1', {}, KEYS)

    expect(result.status).toBe(404)
    expect(result.cacheControl).toBeUndefined()
  })
})

describe('handleOmdb', () => {
  const omdbHit = { Response: 'True', Year: '1999', imdbRating: '7.7', Metascore: '90' }

  it('looks films up by IMDb id and returns their scores keyed by TMDB id', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('omdbapi.com') ? ok(omdbHit) : ok({ imdb_id: 'tt0128445', title: 'Rushmore', release_date: '1998-09-17' }))

    const result = await handleOmdb({ ids: '1585' }, KEYS)

    expect(result).toEqual({ status: 200, body: { 1585: { critic: 90, audience: 77 } }, cacheControl: SHARED_CACHE })
    const omdbUrl = new URL(fetchMock.mock.calls.find(([u]) => String(u).includes('omdbapi.com'))![0])
    expect(omdbUrl.searchParams.get('apikey')).toBe('omdb-secret')
    expect(omdbUrl.searchParams.get('i')).toBe('tt0128445')
  })

  it('leaves out films it could not look up, and keeps a partial answer off the CDN', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('omdbapi.com') ? ok({ Response: 'False', Error: 'Request limit reached!' }) : ok({ imdb_id: 'tt1' }))

    const result = await handleOmdb({ ids: '1585' }, KEYS)

    expect(result).toEqual({ status: 200, body: {}, cacheControl: undefined })
  })

  it('needs ids (at most 25), and a key', async () => {
    expect((await handleOmdb({}, KEYS)).status).toBe(400)
    expect((await handleOmdb({ ids: Array.from({ length: 26 }, (_, i) => i + 1).join(',') }, KEYS)).status).toBe(400)
    expect(await handleOmdb({ ids: '1' }, {})).toEqual({ status: 503, body: { error: 'missing_key', which: 'OMDb' } })
  })
})

describe('handleRecommendations', () => {
  const film = (id: number, popularity = 10) => ({
    id, title: `Film ${id}`, release_date: '2000-01-01', poster_path: null, popularity,
  })

  /** TMDB: source 100 has one actor (1) whose filmography is `films`; OMDb: 80/80 for everything. */
  function stubUpstream(films: (ReturnType<typeof film> & { character?: string; vote_count?: number })[]) {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/movie/100/recommendations')) return ok({ results: [] })
      if (url.includes('omdbapi.com')) {
        return ok({ Response: 'True', Year: '2000', imdbRating: '8.0', Metascore: '80' })
      }
      if (url.includes('/movie/100/credits')) return ok({ cast: [{ id: 1, name: 'Bill Murray', character: '', profile_path: null, order: 0 }] })
      if (url.includes('/person/1/movie_credits')) return ok({ cast: films })
      if (/\/movie\/\d+\?/.test(url)) return ok({ imdb_id: `tt${url.match(/\/movie\/(\d+)/)![1]}`, release_date: '2000-01-01' })
      throw new Error(`unexpected ${url}`)
    })
  }

  it('returns the shared, floor-passing list for the source film, cached at the CDN', async () => {
    stubUpstream([film(100), film(200, 50), film(201, 10)])

    const result = await handleRecommendations({ source: '100' }, KEYS)

    expect(result.status).toBe(200)
    expect(result.cacheControl).toBe(SHARED_CACHE)
    const { items } = result.body as { items: { tmdbId: number; tomatometer: number; viaActors: unknown[] }[] }
    expect(items.map((m) => m.tmdbId)).toEqual([200, 201])
    expect(items[0]).toMatchObject({ tomatometer: 80, popcornmeter: 80 })
    expect((result.body as { actorFilms: unknown }).actorFilms).toEqual({ 1: [100, 200, 201] })
  })

  it("leaves out films an actor is only in as themselves or in archive footage", async () => {
    // Credits as TMDB words them for the cast of Ocean's Eleven.
    const credit = (id: number, character: string) => ({ ...film(id), character })
    stubUpstream([
      credit(200, 'Rusty Ryan'),
      credit(201, 'Self'), // Live 8
      credit(202, '(archive footage)'), // Final Cut: Ladies and Gentlemen
      credit(203, 'Self (archival footage) (uncredited)'),
      credit(204, 'Self - Jay Kelly'),
      credit(205, 'Himself'),
      credit(206, 'Seth Gecko (Archival Photo) (uncredited)'),
      credit(207, 'Will (voice)'),
      credit(208, 'Brad Pitt (uncredited)'), // Being John Malkovich
      credit(209, ''),
      // Two credits in one film: the real role counts.
      credit(210, 'Self'), credit(210, 'Chad Feldheimer'),
      credit(211, 'Self-Help Guru'),
      credit(212, 'Archive Clerk'),
    ])

    const { items, actorFilms } = (await handleRecommendations({ source: '100' }, KEYS)).body as {
      items: { tmdbId: number }[]; actorFilms: Record<string, number[]>
    }

    expect(items.map((m) => m.tmdbId)).toEqual([200, 207, 208, 209, 210, 211, 212])
    // Nor do they count towards ratings or "We loved … with …" captions.
    expect(actorFilms).toEqual({ 1: [200, 207, 208, 209, 210, 211, 212] })
  })

  it('drops an obscure film with only an IMDb score unless it is new and Rotten Tomatoes may yet score it', async () => {
    const recent = `${new Date().getFullYear()}-01-01`
    stubUpstream([film(200), { ...film(201), release_date: recent }, { ...film(202), release_date: recent }])
    const cache: ScoreCache = {
      get: vi.fn().mockResolvedValue(new Map([200, 201, 202].map((id) => [id, { critic: null, audience: 80 }]))),
      put: vi.fn().mockResolvedValue(undefined),
      markPending: vi.fn().mockResolvedValue(undefined),
      due: vi.fn(),
    }
    // The site refused 200 and 201, so nothing is known yet. 202: checked, no page on the site.
    const row = (status: 'not_found' | 'blocked') => ({ status, checkedAt: new Date(), rtPath: null, manualPath: null, attempts: 1, scores: null })
    const rtStore = { known: vi.fn(async () => new Map([[200, row('blocked')], [201, row('blocked')], [202, row('not_found')]])), save: vi.fn() }

    const result = await handleRecommendations({ source: '100' }, KEYS, cache, rtStore)

    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([201])
  })

  it(`returns up to ${SHARED_LIST_SIZE} films so household exclusions still leave a full row`, async () => {
    stubUpstream(Array.from({ length: SHARED_LIST_SIZE + 10 }, (_, i) => film(300 + i, 100 - i)))

    const { items } = (await handleRecommendations({ source: '100' }, KEYS)).body as { items: unknown[] }

    expect(items).toHaveLength(SHARED_LIST_SIZE)
  })

  it('fills a short list with the first two pages of films TMDB finds similar', async () => {
    stubUpstream([film(200)])
    const upstream = fetchMock.getMockImplementation() as (url: string) => Promise<unknown>
    fetchMock.mockImplementation(async (url: string) => {
      if (!url.includes('/movie/100/recommendations')) return upstream(url)
      return ok({ results: [film(new URL(url).searchParams.get('page') === '2' ? 701 : 700)] })
    })

    const result = await handleRecommendations({ source: '100' }, KEYS)

    const { items, actorFilms } = result.body as { items: { tmdbId: number }[]; actorFilms: unknown }
    expect(items.map((m) => m.tmdbId)).toEqual([200, 700, 701])
    expect(actorFilms).toEqual({ 1: [200] })
    expect(result.cacheControl).toBe(SHARED_CACHE)
  })

  it('keeps one page of similar films when the other fails', async () => {
    stubUpstream([film(200)])
    const upstream = fetchMock.getMockImplementation() as (url: string) => Promise<unknown>
    fetchMock.mockImplementation(async (url: string) => {
      if (!url.includes('/movie/100/recommendations')) return upstream(url)
      return new URL(url).searchParams.get('page') === '2' ? { ok: false, status: 429 } : ok({ results: [film(700)] })
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await handleRecommendations({ source: '100' }, KEYS)

    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([200, 700])
    expect(result.cacheControl).toBe(PARTIAL_LIST_CACHE)
  })

  it('still sends the cast matches when the similar films fail, but caches the list for an hour only', async () => {
    stubUpstream([film(200)])
    const upstream = fetchMock.getMockImplementation() as (url: string) => Promise<unknown>
    fetchMock.mockImplementation(async (url: string) => (url.includes('/recommendations') ? { ok: false, status: 429 } : upstream(url)))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await handleRecommendations({ source: '100' }, KEYS)

    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([200])
    expect(result.cacheControl).toBe(PARTIAL_LIST_CACHE)
  })

  it("leaves out a short, going by TMDB's runtime", async () => {
    stubUpstream([{ ...film(200), vote_count: 54 }, { ...film(201), vote_count: 54 }])
    const upstream = fetchMock.getMockImplementation() as (url: string) => Promise<unknown>
    fetchMock.mockImplementation(async (url: string) =>
      /\/movie\/20[01]\?/.test(url) ? ok({ runtime: url.includes('/movie/200') ? 3 : 95 }) : upstream(url))
    const cache: ScoreCache = {
      get: vi.fn().mockResolvedValue(new Map([200, 201].map((id) => [id, { critic: null, audience: 80 }]))),
      put: vi.fn().mockResolvedValue(undefined),
      markPending: vi.fn().mockResolvedValue(undefined),
      due: vi.fn(),
    }

    const { items } = (await handleRecommendations({ source: '100' }, KEYS, cache)).body as { items: { tmdbId: number }[] }

    expect(items.map((m) => m.tmdbId)).toEqual([201])
  })

  it('keeps a film whose runtime lookup fails, but caches the list for an hour only', async () => {
    stubUpstream([{ ...film(200), vote_count: 54 }])
    const upstream = fetchMock.getMockImplementation() as (url: string) => Promise<unknown>
    fetchMock.mockImplementation(async (url: string) => /\/movie\/200\?/.test(url) ? { ok: false, status: 429 } : upstream(url))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const cache: ScoreCache = {
      get: vi.fn().mockResolvedValue(new Map([[200, { critic: null, audience: 80 }]])),
      put: vi.fn().mockResolvedValue(undefined),
      markPending: vi.fn().mockResolvedValue(undefined),
      due: vi.fn(),
    }

    const result = await handleRecommendations({ source: '100' }, KEYS, cache)

    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([200])
    expect(result.cacheControl).toBe(PARTIAL_LIST_CACHE)
  })

  it('uses the score cache first and stores only fresh lookups', async () => {
    stubUpstream([film(200), film(201)])
    const cache: ScoreCache = {
      get: vi.fn().mockResolvedValue(new Map([[200, { critic: 95, audience: 90 }]])),
      put: vi.fn().mockResolvedValue(undefined),
      markPending: vi.fn().mockResolvedValue(undefined),
      due: vi.fn(),
    }

    const { items } = (await handleRecommendations({ source: '100' }, KEYS, cache)).body as {
      items: { tmdbId: number; tomatometer: number }[]
    }

    expect(items.find((m) => m.tmdbId === 200)?.tomatometer).toBe(95)
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('omdbapi.com'))).toHaveLength(1)
    expect(cache.put).toHaveBeenCalledWith(new Map([[201, { critic: 80, audience: 80, imdbId: 'tt201', year: 2000, released: '2000-01-01' }]]))
  })

  it('still answers when the score cache is down', async () => {
    stubUpstream([film(200)])
    const cache: ScoreCache = {
      get: vi.fn().mockRejectedValue(new Error('db down')),
      put: vi.fn().mockRejectedValue(new Error('db down')),
      markPending: vi.fn().mockRejectedValue(new Error('db down')),
      due: vi.fn(),
    }

    const result = await handleRecommendations({ source: '100' }, KEYS, cache)

    expect(result.status).toBe(200)
  })

  it('counts the Rotten Tomatoes scores on record towards the floor and returns them', async () => {
    stubUpstream([film(100), film(200, 50), film(201, 10)])
    const scores = (tomatometer: number, popcornmeter: number) => ({
      tomatometer, popcornmeter, criticsSentiment: null, audienceSentiment: null, certifiedFresh: false, verifiedHot: false,
    })
    const known = (s: ReturnType<typeof scores>) => ({ status: 'found' as const, checkedAt: new Date(), rtPath: null, manualPath: null, attempts: 1, scores: s })
    // OMDb gives 80/80 to both; 201's 20% and 30% pull its Overall to 52.5.
    const rtStore = { known: vi.fn(async () => new Map([[200, known(scores(96, 90))], [201, known(scores(20, 30))]])), save: vi.fn() }

    const result = await handleRecommendations({ source: '100' }, KEYS, undefined, rtStore)

    const { items } = result.body as { items: { tmdbId: number; rt?: unknown }[] }
    expect(items.map((m) => m.tmdbId)).toEqual([200])
    expect(items[0].rt).toMatchObject({ tomatometer: 96, popcornmeter: 90 })
    // Every film had its answer, so the list may sit at the CDN for the day.
    expect(result.cacheControl).toBe(SHARED_CACHE)
    expect(result.after).toBeUndefined()
  })

  it('still answers without Rotten Tomatoes when its table is down', async () => {
    stubUpstream([film(100), film(200)])
    const rtStore = { known: vi.fn(async () => { throw new Error('table down') }), save: vi.fn() }
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await handleRecommendations({ source: '100' }, KEYS, undefined, rtStore)

    expect(result.status).toBe(200)
    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([200])
  })

  /** A table that has never seen any film, and a site with no page for any of them. */
  function unseenRt() {
    const rtStore = { known: vi.fn(async () => new Map()), save: vi.fn(async (_r: { tmdbId: number }) => {}) }
    const filmInfo = vi.fn(async (id: number) => ({ title: `Film ${id}`, year: 2000 }))
    const site = vi.fn(async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({ results: { bindings: [] } }) })) as unknown as typeof fetch
    return { rtStore, deps: { filmInfo, fetch: site } }
  }

  /** Scores of `overall` from both halves for each film, already in the score cache. */
  const cacheOf = (overall: Record<number, number>): ScoreCache => ({
    get: vi.fn().mockResolvedValue(new Map(Object.entries(overall).map(([id, n]) => [Number(id), { critic: n, audience: n }]))),
    put: vi.fn().mockResolvedValue(undefined),
    markPending: vi.fn().mockResolvedValue(undefined),
    due: vi.fn(),
  })

  it("answers without waiting for Rotten Tomatoes's site, then looks up only the films it left out", async () => {
    stubUpstream([film(100), film(200), film(201), film(202)])
    const { rtStore, deps } = unseenRt()

    const result = await handleRecommendations({ source: '100' }, KEYS, cacheOf({ 200: 80, 201: 60, 202: 65 }), rtStore, deps)

    expect((result.body as { items: { tmdbId: number }[] }).items.map((m) => m.tmdbId)).toEqual([200])
    expect(deps.fetch).not.toHaveBeenCalled()
    expect(rtStore.save).not.toHaveBeenCalled()
    // Films are still waiting for Rotten Tomatoes, so the list sits at the CDN for an hour, not a day.
    expect(result.cacheControl).toBe(PARTIAL_LIST_CACHE)

    await result.after!()

    expect(rtStore.save.mock.calls.map(([r]) => r.tmdbId).sort()).toEqual([201, 202])
  })

  it('leaves films on the list to their own cards', async () => {
    stubUpstream([film(100), film(200)])
    const { rtStore, deps } = unseenRt()

    const result = await handleRecommendations({ source: '100' }, KEYS, undefined, rtStore, deps)

    expect(result.cacheControl).toBe(PARTIAL_LIST_CACHE)
    expect(result.after).toBeUndefined()
  })

  it(`spends at most ${RECOMMENDATION_RT_LOOKUPS} lookups, on the best films by the scores already known`, async () => {
    const ids = Array.from({ length: RECOMMENDATION_RT_LOOKUPS + 2 }, (_, i) => 200 + i)
    stubUpstream([film(100), ...ids.map((id) => film(id))])
    const { rtStore, deps } = unseenRt()

    // All under the floor: 200 scores worst, the last best.
    const overall = Object.fromEntries(ids.map((id) => [id, id - 150]))
    const result = await handleRecommendations({ source: '100' }, KEYS, cacheOf(overall), rtStore, deps)
    await result.after!()

    expect(rtStore.save.mock.calls.map(([r]) => r.tmdbId).sort()).toEqual(ids.slice(2))
  })

  it('logs a failure in the lookups after the answer instead of throwing', async () => {
    stubUpstream([film(100), film(200)])
    const { rtStore, deps } = unseenRt()
    const result = await handleRecommendations({ source: '100' }, KEYS, cacheOf({ 200: 60 }), rtStore, deps)
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    rtStore.known.mockRejectedValue(new Error('table down'))

    await expect(result.after!()).resolves.toBeUndefined()

    expect(log).toHaveBeenCalled()
  })

  it('rejects a bad source id and a missing token', async () => {
    expect((await handleRecommendations({ source: 'abc' }, KEYS)).status).toBe(400)
    expect((await handleRecommendations({ source: '100' }, {})).status).toBe(503)
  })

  it('does not cache a TMDB failure', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })

    const result = await handleRecommendations({ source: '100' }, KEYS)

    expect(result.status).toBe(500)
    expect(result.cacheControl).toBeUndefined()
  })
})

describe('handleRt', () => {
  const found = { tomatometer: 90, popcornmeter: 85, criticsSentiment: 'POSITIVE', audienceSentiment: 'POSITIVE', certifiedFresh: true, verifiedHot: false } as const
  const store = (rows: Record<number, unknown>) => ({
    films: async () => [],
    known: async (ids: number[]) => new Map(ids.filter((id) => rows[id]).map((id) => [id, rows[id]])),
    save: async () => {},
  }) as never
  const row = (status: string, scores: unknown = null) => ({ status, checkedAt: new Date(), rtPath: null, manualPath: null, attempts: 0, scores })

  it('refuses a missing or oversized batch', async () => {
    expect((await handleRt({}, KEYS, store({}))).status).toBe(400)
    const ids = Array.from({ length: 26 }, (_, i) => i + 1).join(',')
    expect((await handleRt({ ids }, KEYS, store({}))).status).toBe(400)
  })
  it('answers nothing without the table (local dev)', async () => {
    expect(await handleRt({ ids: '1' }, KEYS)).toEqual({ status: 200, body: {} })
  })
  it('answers from the table, null for no score, and lets the CDN keep a complete answer', async () => {
    const result = await handleRt({ ids: '1,2' }, KEYS, store({ 1: row('found', found), 2: row('not_found') }))
    expect(result).toEqual({ status: 200, body: { 1: found, 2: null }, cacheControl: SHARED_CACHE })
  })
  it('looks nothing up on the site without a TMDB token, since there are no titles to search with', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await handleRt({ ids: '1,9' }, {}, store({ 1: row('found', found) }))
    expect(result).toEqual({ status: 200, body: { 1: found }, cacheControl: undefined })
    expect(fetchMock).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
  it('keeps a partial answer off the CDN', async () => {
    const result = await handleRt({ ids: '1,3' }, KEYS, store({ 1: row('found', found), 3: row('blocked') }))
    expect(result).toEqual({ status: 200, body: { 1: found }, cacheControl: undefined })
  })
  it('reports a table failure as an error, which the CDN never keeps', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const broken = { known: async () => { throw new Error('db down') } } as never
    expect(await handleRt({ ids: '1' }, KEYS, broken)).toEqual({ status: 502, body: { error: 'rt_failed' } })
    spy.mockRestore()
  })
})
