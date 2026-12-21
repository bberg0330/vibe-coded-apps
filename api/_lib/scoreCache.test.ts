// The Supabase-backed stores are tested against a recording fake of the client:
// each test checks what the store *sent* (filters, rows, chunking) and how it
// maps what comes back. The SQL itself is covered by the migrations.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { REFRESH_EVERY_DAYS } from './scoreFreshness'

type Call = { table?: string; method: string; args: unknown[] }
let calls: Call[]
let results: Array<{ data?: unknown; error?: unknown }>
/** Answers queued per table, taken before `results`: reads that run at once can't depend on an order. */
let tableResults: Record<string, Array<{ data?: unknown; error?: unknown }>>

/** Chainable, awaitable stand-in for a PostgREST builder; resolves to the next queued result. */
function builder(table: string) {
  const b: Record<string, unknown> = {}
  for (const method of ['select', 'upsert', 'insert', 'delete', 'update', 'in', 'eq', 'not', 'or', 'gte', 'order', 'limit', 'range']) {
    b[method] = (...args: unknown[]) => { calls.push({ table, method, args }); return b }
  }
  b.maybeSingle = () => b
  b.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
    Promise.resolve(tableResults[table]?.shift() ?? results.shift() ?? { data: [], error: null }).then(resolve, reject)
  return b
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    rpc: (fn: string, args: unknown) => { calls.push({ method: 'rpc', args: [fn, args] }); return Promise.resolve(results.shift() ?? { error: null }) },
  }),
}))

const {
  dueFilter, METASCORE_SINCE, supabaseScoreCache, supabaseScoreReader, supabaseBackfillStore, supabaseRewindStore, supabaseRewindReader, supabaseAlertStore, supabaseRtStore,
} = await import('./scoreCache')

const { REWIND_RANKING_VERSION } = await import('./rewind')

const NOW = new Date('2026-06-15T12:00:00.000Z')
const callsTo = (method: string, table?: string) => calls.filter((c) => c.method === method && (table === undefined || c.table === table))

beforeEach(() => {
  calls = []
  results = []
  tableResults = {}
  vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'key')
})
afterEach(() => { vi.unstubAllEnvs() })

describe('Rotten Tomatoes store', () => {
  const found = {
    tmdbId: 7, status: 'found' as const, rtPath: 'm/x', foundBy: 'direct' as const, attempts: 0, lastError: null, checkedAt: NOW,
    counts: { criticReviews: 431, audienceRatings: 25000 },
    scores: { tomatometer: 90, popcornmeter: 80, criticsSentiment: 'POSITIVE' as const, audienceSentiment: 'POSITIVE' as const, certifiedFresh: true, verifiedHot: false },
  }

  it('save: writes the scores of a found page, but never manual_path', async () => {
    await supabaseRtStore()!.save(found)
    const [row] = callsTo('upsert')[0].args as [Record<string, unknown>]
    expect(row).toMatchObject({ tmdb_id: 7, status: 'found', rt_path: 'm/x', tomatometer: 90, popcornmeter: 80, certified_fresh: true, found_by: 'direct' })
    expect(row).not.toHaveProperty('manual_path')
  })

  it('save: writes the counts and marks them read, so the page is not read again for them', async () => {
    await supabaseRtStore()!.save(found)
    const [row] = callsTo('upsert')[0].args as [Record<string, unknown>]
    expect(row).toMatchObject({ critic_review_count: 431, audience_rating_count: 25000, counts_read: true })
  })

  it('save: a miss or refusal leaves the earlier page and scores alone', async () => {
    await supabaseRtStore()!.save({ ...found, status: 'blocked', scores: null, counts: null, rtPath: null, foundBy: null, attempts: 2, lastError: 'HTTP 429' })
    const [row] = callsTo('upsert')[0].args as [Record<string, unknown>]
    expect(row).toMatchObject({ tmdb_id: 7, status: 'blocked', attempts: 2, last_error: 'HTTP 429' })
    for (const column of ['rt_path', 'tomatometer', 'popcornmeter', 'found_by', 'certified_fresh', 'critic_review_count', 'counts_read']) expect(row).not.toHaveProperty(column)
  })

  it('films: every saved year\'s top films, newest year first, then every year\'s contenders, taking the year and release date from the release date', async () => {
    results = [{ data: [
      { year: 2026, films: [{ tmdbId: 1, title: 'A', releaseDate: '2026-03-01' }, { tmdbId: 2, title: 'B' }, { title: 'no id' }], contenders: [{ tmdbId: 4, title: 'D' }] },
      { year: 2025, films: [{ tmdbId: 3, title: 'C', releaseDate: '2024-12-31' }], contenders: null },
    ] }]
    expect(await supabaseRtStore()!.films()).toEqual([
      { tmdbId: 1, title: 'A', year: 2026, released: '2026-03-01' }, { tmdbId: 2, title: 'B', year: 2026, released: null },
      { tmdbId: 3, title: 'C', year: 2024, released: '2024-12-31' },
      { tmdbId: 4, title: 'D', year: 2026, released: null },
    ])
  })

  it('household: the watchlist\'s films, then history\'s, with their release dates from the score table', async () => {
    results = [
      { data: {
        watchlist: [{ movie: { tmdbId: 1, title: 'Listed', year: 2026 } }, { movie: { title: 'no id' } }],
        history: [{ movie: { tmdbId: 2, title: 'Watched', year: null } }],
      } },
      { data: [{ tmdb_id: '1', released: '2026-03-01' }] },
    ]
    expect(await supabaseRtStore()!.household!()).toEqual([
      { tmdbId: 1, title: 'Listed', year: 2026, released: '2026-03-01' }, { tmdbId: 2, title: 'Watched', year: null, released: null },
    ])
    expect(calls[0].table).toBe('movie_night_store')
    expect(callsTo('in', 'movie_night_scores')[0].args).toEqual(['tmdb_id', [1, 2]])
  })

  it('known: maps rows by tmdb id', async () => {
    results = [{ data: [{ tmdb_id: '7', status: 'not_found', rt_path: null, manual_path: 'm/y', attempts: 3, checked_at: NOW.toISOString(), tomatometer: null, popcornmeter: null }] }]
    expect((await supabaseRtStore()!.known([7])).get(7)).toEqual({ status: 'not_found', checkedAt: NOW, rtPath: null, manualPath: 'm/y', attempts: 3, lastError: null, scores: null, counts: { criticReviews: null, audienceRatings: null }, countsRead: false })
  })

  it('known: reads the counts and whether they have been read', async () => {
    results = [{ data: [{ tmdb_id: '7', status: 'found', rt_path: 'm/x', manual_path: null, attempts: 0, checked_at: NOW.toISOString(), tomatometer: 90, popcornmeter: 80, critic_review_count: 431, audience_rating_count: 25000, counts_read: true }] }]
    expect((await supabaseRtStore()!.known([7])).get(7)).toMatchObject({ counts: { criticReviews: 431, audienceRatings: 25000 }, countsRead: true })
  })
})

describe('without Supabase credentials', () => {
  it('every store is undefined, so lookups skip the cache instead of crashing', () => {
    vi.stubEnv('SUPABASE_URL', '')
    for (const make of [supabaseScoreCache, supabaseBackfillStore, supabaseRewindStore, supabaseRewindReader, supabaseAlertStore]) {
      expect(make()).toBeUndefined()
    }
  })
})

describe('dueFilter', () => {
  it('selects never-fetched rows and films still settling past their refresh date, undated ones included', () => {
    const day = 24 * 60 * 60 * 1000
    const refresh = new Date(NOW.getTime() - REFRESH_EVERY_DAYS * day).toISOString()
    expect(dueFilter(NOW)).toBe([
      'fetched_at.is.null',
      // Released in the last 90 days (or not out yet): re-read weekly, "no rating" answers included. After that, never.
      `and(released.gte.2026-03-17,fetched_at.lt.${refresh})`,
      // No release date on record yet: this year's and last year's films, until a refresh saves one.
      `and(released.is.null,year.gte.2025,fetched_at.lt.${refresh})`,
      // Neither: usually a film not out yet. Re-read weekly until TMDB dates it.
      `and(released.is.null,year.is.null,fetched_at.lt.${refresh})`,
    ].join(','))
  })
})

describe('score cache', () => {
  it('get: asks only for rows fetched since the Metascore switch and maps them by tmdb id; an empty list makes no query', async () => {
    const cache = supabaseScoreCache()!
    expect((await cache.get([])).size).toBe(0)
    expect(calls).toHaveLength(0)

    results = [{ data: [{ tmdb_id: '5', critic: 80, audience: null }] }]
    const found = await cache.get([5, 6])
    expect(found.get(5)).toEqual({ critic: 80, audience: null })
    // Older rows hold a Rotten Tomatoes score (or none): a miss, so /api/omdb fetches the Metascore now.
    expect(callsTo('gte')[0].args).toEqual(['fetched_at', METASCORE_SINCE])
    expect(callsTo('in')[0].args).toEqual(['tmdb_id', [5, 6]])
  })

  it('reader.all: reads only rows fetched since the Metascore switch, keyed by tmdb id', async () => {
    tableResults = { ['movie_night_scores']: [{ data: [{ tmdb_id: 11036, critic: 51, audience: 78 }] }] }
    expect(await supabaseScoreReader()!.all()).toEqual({ '11036': { critic: 51, audience: 78 } })
    expect(callsTo('gte')[0].args).toEqual(['fetched_at', METASCORE_SINCE])
    expect(callsTo('not')).toHaveLength(0)
  })

  it('reader.all: adds Rotten Tomatoes answers, with or without an OMDb answer: scores, or null for no score', async () => {
    tableResults = {
      movie_night_scores: [{ data: [{ tmdb_id: 1, critic: 51, audience: 78 }] }],
      movie_night_rt: [{ data: [
        { tmdb_id: 1, tomatometer: 93, popcornmeter: null, critics_sentiment: 'POSITIVE', audience_sentiment: null, certified_fresh: true, verified_hot: false },
        { tmdb_id: 2, tomatometer: 19, popcornmeter: 53, critics_sentiment: 'NEGATIVE', audience_sentiment: 'NEGATIVE', certified_fresh: false, verified_hot: false },
        { tmdb_id: 3, tomatometer: null, popcornmeter: null, critics_sentiment: null, audience_sentiment: null, certified_fresh: false, verified_hot: false },
        { tmdb_id: 4, status: 'not_found', last_error: null, tomatometer: null, popcornmeter: null },
        { tmdb_id: 5, status: 'not_found', last_error: 'Wikidata HTTP 502', tomatometer: null, popcornmeter: null },
      ] }],
    }
    const all = await supabaseScoreReader()!.all()
    expect(all['1']).toEqual({
      critic: 51, audience: 78,
      rt: { tomatometer: 93, popcornmeter: null, criticsSentiment: 'POSITIVE', audienceSentiment: null, certifiedFresh: true, verifiedHot: false },
    })
    expect(all['2']).toEqual({ rt: { tomatometer: 19, popcornmeter: 53, criticsSentiment: 'NEGATIVE', audienceSentiment: 'NEGATIVE', certifiedFresh: false, verifiedHot: false } })
    // "No score" is an answer too, so the browser doesn't ask again: a page with neither, or no page.
    expect(all['3']).toEqual({ rt: null })
    expect(all['4']).toEqual({ rt: null })
    // A miss that came with an error is no answer: the browser may ask /api/rt again.
    expect(all['5']).toBeUndefined()
    const rtSelect = calls.find((c) => c.table === 'movie_night_rt' && c.method === 'in')!
    expect(rtSelect.args).toEqual(['status', ['found', 'not_found']])
  })

  it('reader.all: reads Rotten Tomatoes in pages of 1000, in one wave, up to the short page', async () => {
    const row = (id: number) => ({ tmdb_id: id, tomatometer: 50, popcornmeter: null, critics_sentiment: 'POSITIVE', audience_sentiment: null, certified_fresh: false, verified_hot: false })
    tableResults = { movie_night_rt: [{ data: Array.from({ length: 1000 }, (_, i) => row(i + 1)) }, { data: [row(1001)] }] }
    const all = await supabaseScoreReader()!.all()
    expect(Object.keys(all)).toHaveLength(1001)
    // The whole wave is asked for together; rows after the short page are not read as answers.
    expect(callsTo('range', 'movie_night_rt').map((c) => c.args).slice(0, 2)).toEqual([[0, 999], [1000, 1999]])
  })

  it('reader.all: reads OMDb scores in pages of 1000, in tmdb id order, up to the short page', async () => {
    const row = (id: number) => ({ tmdb_id: id, critic: 60, audience: 70 })
    tableResults = { movie_night_scores: [{ data: Array.from({ length: 1000 }, (_, i) => row(i + 1)) }, { data: [row(1001)] }] }
    const all = await supabaseScoreReader()!.all()
    expect(Object.keys(all)).toHaveLength(1001)
    expect(callsTo('range', 'movie_night_scores').map((c) => c.args).slice(0, 2)).toEqual([[0, 999], [1000, 1999]])
    // A stable order, so pages neither skip nor repeat rows.
    expect(callsTo('order', 'movie_night_scores')[0].args).toEqual(['tmdb_id'])
  })

  it('reader.all: asks for a wave of pages at once, and reads further waves only while pages are full', async () => {
    const full = () => ({ data: Array.from({ length: 1000 }, (_, i) => ({ tmdb_id: i, critic: 1, audience: 1 })) })
    // 8 full pages fill the first wave, so a second wave is needed; its first page is short.
    tableResults = { movie_night_scores: [...Array.from({ length: 8 }, full), { data: [{ tmdb_id: 99999, critic: 1, audience: 1 }] }] }
    await supabaseScoreReader()!.all()
    expect(callsTo('range', 'movie_night_scores')).toHaveLength(16)
    expect(callsTo('range', 'movie_night_scores')[8].args).toEqual([8000, 8999])
  })

  it('reader.all: still serves the OMDb scores when the Rotten Tomatoes read fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    tableResults = { movie_night_scores: [{ data: [{ tmdb_id: 1, critic: 51, audience: 78 }] }], movie_night_rt: [{ error: new Error('rt table missing') }] }
    expect(await supabaseScoreReader()!.all()).toEqual({ '1': { critic: 51, audience: 78 } })
    expect(err).toHaveBeenCalled()
    err.mockRestore()
  })

  it('put: upserts by tmdb_id, stamping fetched_at and defaulting missing scores to null', async () => {
    await supabaseScoreCache()!.put(new Map([[7, { imdbId: 'tt7', year: 2020, released: '2020-02-14' }], [8, { imdbId: null, year: null }]]) as never)
    const [rows, options] = callsTo('upsert')[0].args as [Array<Record<string, unknown>>, unknown]
    expect(options).toEqual({ onConflict: 'tmdb_id' })
    expect(rows[0]).toMatchObject({ tmdb_id: 7, critic: null, audience: null, imdb_id: 'tt7', year: 2020, released: '2020-02-14' })
    expect(rows[1]).toMatchObject({ tmdb_id: 8, released: null })
    expect(typeof rows[0].fetched_at).toBe('string')
  })

  it('markPending: records new films without overwriting ones already on record', async () => {
    await supabaseScoreCache()!.markPending([{ tmdbId: 1, year: 1999 }, { tmdbId: 2 }] as never)
    const [rows, options] = callsTo('upsert')[0].args
    expect(rows).toEqual([{ tmdb_id: 1, year: 1999 }, { tmdb_id: 2, year: null }])
    expect(options).toEqual({ onConflict: 'tmdb_id', ignoreDuplicates: true })
  })

  it('due: oldest first (never-fetched first, newest year breaking ties), capped at the limit', async () => {
    results = [{ data: [{ tmdb_id: '9', year: 2024, released: '2024-05-03' }] }]
    const due = await supabaseScoreCache()!.due(25, NOW)
    expect(due).toEqual([{ tmdbId: 9, year: 2024, released: '2024-05-03' }])
    expect(callsTo('or')[0].args).toEqual([dueFilter(NOW)])
    expect(callsTo('order').map((c) => c.args)).toEqual([
      ['fetched_at', { ascending: true, nullsFirst: true }],
      ['year', { ascending: false, nullsFirst: false }],
    ])
    expect(callsTo('limit')[0].args).toEqual([25])
  })

  it('throws the database error rather than returning an empty answer', async () => {
    results = [{ data: null, error: new Error('db down') }]
    await expect(supabaseScoreCache()!.get([1])).rejects.toThrow('db down')
  })
})

describe('backfill store', () => {
  it('cursor: null before the first run, then the saved year and page', async () => {
    const store = supabaseBackfillStore()!
    results = [{ data: null }]
    expect(await store.cursor()).toBeNull()
    results = [{ data: { year: 2001, page: 3, updated_at: 'x' } }]
    expect(await store.cursor()).toEqual({ year: 2001, page: 3 })
  })

  it('known: an empty list makes no query; otherwise returns the ids already stored', async () => {
    const store = supabaseBackfillStore()!
    expect((await store.known([])).size).toBe(0)
    expect(calls).toHaveLength(0)
    results = [{ data: [{ tmdb_id: '3' }] }]
    expect([...(await store.known([3, 4]))]).toEqual([3])
  })
})

describe('Rewind store', () => {
  const film = (tmdbId: number) => ({ tmdbId })

  it('save: carries forward films that dropped out of the list, without repeating ones that are back', async () => {
    results = [{ data: { films: [film(1), film(2)], former_ids: [9, 2] } }, { error: null }]
    await supabaseRewindStore()!.save(2020, [film(2), film(3)] as never, NOW, null, { contenders: [film(4)] as never, rtSettled: false })
    const row = callsTo('upsert')[0].args[0] as Record<string, unknown>
    // 1 dropped out now; 9 was already former; 2 is in the list again so it is not "former".
    // A contender was never in the list, so it is not "former" either.
    expect(row.former_ids).toEqual([1, 9])
    // Stamped with the ranking that built it, so an older list can be rebuilt later.
    expect(row).toMatchObject({
      year: 2020, refresh_after: null, computed_at: NOW.toISOString(), ranking_version: REWIND_RANKING_VERSION, contenders: [film(4)], rt_settled: false,
    })
  })

  it('save: a first save has nothing to carry forward', async () => {
    results = [{ data: null }, { error: null }]
    await supabaseRewindStore()!.save(2021, [film(1)] as never, NOW, new Date('2026-07-01T00:00:00.000Z'), { contenders: [], rtSettled: false })
    const row = callsTo('upsert')[0].args[0] as Record<string, unknown>
    expect(row.former_ids).toEqual([])
    expect(row.refresh_after).toBe('2026-07-01T00:00:00.000Z')
  })

  it('scores: asks in chunks of 200 so a big year does not overflow the URL, and returns what OMDb said', async () => {
    const ids = Array.from({ length: 450 }, (_, i) => i + 1)
    results = [{ data: [{ tmdb_id: 1, critic: 80, audience: 70 }] }, { data: [{ tmdb_id: 201, critic: null, audience: null }] }, { data: [] }]
    const found = await supabaseRewindStore()!.scores(ids)
    expect(callsTo('in').filter((c) => c.table === 'movie_night_scores').map((c) => (c.args[1] as number[]).length)).toEqual([200, 200, 50])
    // Only films OMDb has answered; a "no rating" answer is still an answer.
    expect(callsTo('not')[0].args).toEqual(['fetched_at', 'is', null])
    expect([...found.keys()].sort()).toEqual([1, 201])
    expect(found.get(1)).toEqual({ critic: 80, audience: 70 })
    expect(found.get(201)).toEqual({ critic: null, audience: null })
  })

  it('scores: adds the Rotten Tomatoes scores on record, for rated films only', async () => {
    results = [
      { data: [{ tmdb_id: 1, critic: 80, audience: 70 }, { tmdb_id: 2, critic: null, audience: null }] },
      { data: [
        { tmdb_id: 1, status: 'found', rt_path: 'm/one', tomatometer: 92, popcornmeter: 88, critics_sentiment: 'POSITIVE', audience_sentiment: 'POSITIVE', certified_fresh: true, verified_hot: false, critic_review_count: 431, audience_rating_count: 25000 },
        // A found page with neither score adds nothing.
        { tmdb_id: 2, status: 'found', tomatometer: null, popcornmeter: null, critics_sentiment: null, audience_sentiment: null, certified_fresh: false, verified_hot: false },
      ] },
    ]
    const found = await supabaseRewindStore()!.scores([1, 2, 3])
    const rtQuery = calls.filter((c) => c.table === 'movie_night_rt')
    // Asked only about films OMDb has answered, so Rotten Tomatoes never makes film 3 count as rated.
    expect(rtQuery.find((c) => c.method === 'in')!.args[1]).toEqual([1, 2])
    expect(rtQuery.find((c) => c.method === 'eq')!.args).toEqual(['status', 'found'])
    expect(found.get(1)).toMatchObject({ critic: 80, audience: 70, rt: { tomatometer: 92, popcornmeter: 88, certifiedFresh: true }, rtPath: 'm/one', rtCounts: { criticReviews: 431, audienceRatings: 25000 } })
    expect(found.get(2)).toEqual({ critic: null, audience: null })
    expect(found.has(3)).toBe(false)
  })

  it('scores: fails when the Rotten Tomatoes table does, so no year is saved without it', async () => {
    results = [{ data: [{ tmdb_id: 1, critic: 80, audience: 70 }] }, { error: new Error('rt down') }]
    await expect(supabaseRewindStore()!.scores([1])).rejects.toThrow('rt down')
  })

  it('queue: adds pending rows for films not on record and leaves the rest alone; an empty list makes no query', async () => {
    const store = supabaseRewindStore()!
    await store.queue([])
    expect(calls).toHaveLength(0)

    results = [{ error: null }]
    await store.queue([{ tmdbId: 588648, year: 2024 }, { tmdbId: 801688, year: 2024 }])
    const upsert = callsTo('upsert')[0]
    expect(upsert.args[0]).toEqual([{ tmdb_id: 588648, year: 2024 }, { tmdb_id: 801688, year: 2024 }])
    expect(upsert.args[1]).toEqual({ onConflict: 'tmdb_id', ignoreDuplicates: true })
  })

  it('saved: maps each year to its refresh date (null when it never expires) and the ranking that built it', async () => {
    results = [{ data: [
      { year: 2020, refresh_after: '2026-07-01T00:00:00.000Z', ranking_version: 2 },
      { year: 2019, refresh_after: null, ranking_version: 1 },
      // A row from before the column existed counts as the original ranking.
      { year: 2018, refresh_after: null },
      // So does a value we can't read: it must not look newer than every ranking and never be rebuilt.
      { year: 2017, refresh_after: null, ranking_version: 'x' },
    ] }]
    const saved = await supabaseRewindStore()!.saved()
    expect(saved.get(2020)).toEqual({ refreshAfter: new Date('2026-07-01T00:00:00.000Z'), version: 2 })
    expect(saved.get(2019)).toEqual({ refreshAfter: null, version: 1 })
    expect(saved.get(2018)).toEqual({ refreshAfter: null, version: 1 })
    expect(saved.get(2017)).toEqual({ refreshAfter: null, version: 1 })
  })

  it('saved: lists the top films and contenders of a year Rotten Tomatoes had not fully answered for', async () => {
    results = [{ data: [
      { year: 2020, refresh_after: null, ranking_version: 7, rt_settled: false, films: [film(1), { title: 'no id' }], contenders: [film(2)] },
      { year: 2019, refresh_after: null, ranking_version: 7, rt_settled: true, films: [film(3)], contenders: [film(4)] },
    ] }]
    const saved = await supabaseRewindStore()!.saved()
    expect(saved.get(2020)).toEqual({ refreshAfter: null, version: 7, unsettledIds: [1, 2] })
    expect(saved.get(2019)).toEqual({ refreshAfter: null, version: 7 })
  })

  it('rtAnswered: films with a page found or a clean miss (not one that came with an error), asked in chunks of 200', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => i + 1)
    results = [{ data: [{ tmdb_id: '1' }] }, { data: [{ tmdb_id: 201 }] }]
    expect([...await supabaseRewindStore()!.rtAnswered(ids)]).toEqual([1, 201])
    expect(callsTo('in', 'movie_night_rt').map((c) => c.args)).toEqual([['tmdb_id', ids.slice(0, 200)], ['tmdb_id', ids.slice(200)]])
    expect(callsTo('or', 'movie_night_rt')[0].args).toEqual(['and(status.eq.found,counts_read.eq.true),and(status.eq.not_found,last_error.is.null)'])
  })
})

describe('Rewind reader', () => {
  it('years: leaves out years with no rankable films', async () => {
    results = [{ data: [
      { year: 2020, films: [{ tmdbId: 1 }, { tmdbId: 2 }], former_ids: ['7'] },
      { year: 2019, films: [], former_ids: null },
    ] }]
    expect(await supabaseRewindReader()!.years()).toEqual([{ year: 2020, ids: [1, 2], formerIds: [7] }])
  })

  it('year: an unsaved year is null (locked); a saved year with no films is an empty list', async () => {
    const reader = supabaseRewindReader()!
    results = [{ data: null }]
    expect(await reader.year(2020)).toBeNull()
    results = [{ data: { films: [], former_ids: null } }]
    expect(await reader.year(2020)).toEqual({ films: [], formerIds: [] })
  })
})

describe('alert store', () => {
  it('forgetAvailability: keeps the listed films, or clears everything when none are kept', async () => {
    const store = supabaseAlertStore()!
    await store.forgetAvailability([4, 5])
    expect(callsTo('not')[0].args).toEqual(['tmdb_id', 'in', '(4,5)'])
    calls = []
    await store.forgetAvailability([])
    expect(callsTo('gte')[0].args).toEqual(['tmdb_id', 0])
  })

  it('alertsFor: hides alerts this profile already cleared, newest first', async () => {
    results = [{ data: [{ id: '1', tmdb_id: '8', title: 'Heat', poster_path: null, where: 'Stream · Netflix', kind: 'left', created_at: 'c', cleared_by: [] }] }]
    const alerts = await supabaseAlertStore()!.alertsFor('laura', NOW)
    expect(alerts).toEqual([{ id: 1, tmdbId: 8, title: 'Heat', posterPath: null, where: 'Stream · Netflix', kind: 'left', createdAt: 'c' }])
    expect(callsTo('not')[0].args).toEqual(['cleared_by', 'cs', '{laura}'])
  })

  it('clear: one atomic database function call, with null meaning "all"', async () => {
    await supabaseAlertStore()!.clear('laura')
    expect(callsTo('rpc')[0].args).toEqual(['movie_night_clear_alerts', { p_profile: 'laura', p_ids: null }])
  })

  it('household: falls back to empty lists when no store row exists', async () => {
    results = [{ data: null }]
    expect(await supabaseAlertStore()!.household()).toEqual({ watchlist: [], enabledServices: [], history: [] })
  })
})

describe('Rotten Tomatoes store', () => {
  it('scored: reads films with a year from the score table, newest first, one page at a time', async () => {
    results = [{ data: [{ tmdb_id: 7, year: 2026, released: '2026-11-20' }, { tmdb_id: '8', year: 1999, released: null }] }]
    expect(await supabaseRtStore()!.scored!(500, 500)).toEqual([{ tmdbId: 7, year: 2026, released: '2026-11-20' }, { tmdbId: 8, year: 1999, released: null }])
    expect(calls[0].table).toBe('movie_night_scores')
    expect(callsTo('not')[0].args).toEqual(['year', 'is', null])
    expect(callsTo('order').map((c) => c.args)).toEqual([['year', { ascending: false }], ['tmdb_id']])
    expect(callsTo('range')[0].args).toEqual([500, 999])
  })

  it('known: carries the last error and the scores on record', async () => {
    results = [{ data: [
      { tmdb_id: 1, status: 'found', rt_path: 'm/a', manual_path: null, attempts: 0, checked_at: NOW.toISOString(), last_error: null,
        tomatometer: 90, popcornmeter: null, critics_sentiment: 'POSITIVE', audience_sentiment: null, certified_fresh: true, verified_hot: false },
      { tmdb_id: 2, status: 'not_found', rt_path: null, manual_path: null, attempts: 1, checked_at: NOW.toISOString(), last_error: 'Wikidata HTTP 502',
        tomatometer: null, popcornmeter: null, critics_sentiment: null, audience_sentiment: null, certified_fresh: false, verified_hot: false },
    ] }]
    const known = await supabaseRtStore()!.known([1, 2])
    expect(known.get(1)).toMatchObject({ status: 'found', lastError: null, scores: {
      tomatometer: 90, popcornmeter: null, criticsSentiment: 'POSITIVE', audienceSentiment: null, certifiedFresh: true, verifiedHot: false,
    } })
    expect(known.get(2)).toMatchObject({ status: 'not_found', lastError: 'Wikidata HTTP 502', scores: null })
  })
})
