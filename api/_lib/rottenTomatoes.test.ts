import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  isDue, lookUpRt, normalizeRtPath, parseRtPage, slugCandidates, syncRottenTomatoes, titleSlug, tmdbFilmInfo, wikidataPath, rtOnDemand, SCORED_PAGE, ON_DEMAND_MAX,
  type RtFilm, type RtKnown, type RtRecord, type RtStore,
} from './rottenTomatoes'

const NOW = new Date('2026-12-19T09:00:00Z')
const DAY = 86_400_000

/** The parts of a real film page that matter, in the shape Rotten Tomatoes serves them. */
function page(opts: { critics?: [string, string, boolean]; audience?: [string, string, boolean]; created?: string; reviews?: string; ratings?: string } = {}) {
  const block = (key: string, title: string, v?: [string, string, boolean], extra = '') =>
    v ? `"${key}":{"averageRating":"9.80","certified":${v[2]},${extra}"likedCount":151,"scorePercent":"${v[0]}","sentiment":"${v[1]}","title":"${title}"},` : ''
  return `<html><script type="application/ld+json">{"name":"x","dateCreated":"${opts.created ?? '1972-03-15'}"}</script>` +
    `<script>{${block('criticsScore', 'Tomatometer', opts.critics, opts.reviews ?? '"reviewCount":431,')}${block('audienceScore', 'Popcornmeter', opts.audience, opts.ratings ?? '"bandedRatingCount":"25,000+ Verified Ratings",')}"x":1}</script></html>`
}
const godfather = page({ critics: ['97%', 'POSITIVE', true], audience: ['98%', 'POSITIVE', false] })

const res = (status: number, body = '') => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body || '{}') }) as Response
/** A fake site: pages by path, anything else 404. Wikidata answers with `wikidata`. */
function fakeSite(pages: Record<string, string | number>, wikidata?: string | number) {
  return vi.fn(async (url: string) => {
    if (url.startsWith('https://query.wikidata.org')) {
      if (typeof wikidata === 'number') return res(wikidata)
      return res(200, JSON.stringify({ results: { bindings: wikidata ? [{ rt: { value: wikidata } }] : [] } }))
    }
    const path = url.replace('https://www.rottentomatoes.com/', '')
    const hit = pages[path]
    if (typeof hit === 'number') return res(hit)
    return hit ? res(200, hit) : res(404)
  }) as unknown as typeof fetch
}

const film = (over: Partial<RtFilm> = {}): RtFilm => ({ tmdbId: 238, title: 'The Godfather', year: 1972, ...over })

describe('parseRtPage', () => {
  it('reads both scores, sentiment, certification and the release year', () => {
    expect(parseRtPage(godfather)).toEqual({
      tomatometer: 97, popcornmeter: 98, criticsSentiment: 'POSITIVE', audienceSentiment: 'POSITIVE',
      certifiedFresh: true, verifiedHot: false, year: 1972, counts: { criticReviews: 431, audienceRatings: 25000 },
    })
  })
  it('keeps Rotten Tomatoes\' own negative call (Cats: 19% and 53%)', () => {
    const p = parseRtPage(page({ critics: ['19%', 'NEGATIVE', false], audience: ['53%', 'NEGATIVE', false], created: '2019-12-20' }))
    expect(p).toMatchObject({ tomatometer: 19, popcornmeter: 53, criticsSentiment: 'NEGATIVE', audienceSentiment: 'NEGATIVE', year: 2019 })
  })
  it('marks Verified Hot from the audience flag', () => {
    expect(parseRtPage(page({ critics: ['80%', 'POSITIVE', false], audience: ['95%', 'POSITIVE', true] }))).toMatchObject({ verifiedHot: true, certifiedFresh: false })
  })
  it('gives null for a score that is missing or unreadable, and no sentiment with it', () => {
    expect(parseRtPage(page({ critics: ['', 'POSITIVE', true], audience: ['61%', 'POSITIVE', false] })))
      .toMatchObject({ tomatometer: null, criticsSentiment: null, certifiedFresh: false, popcornmeter: 61 })
  })
  it('reads the count behind each score: critic reviews, and the floor of the verified audience ratings', () => {
    expect(parseRtPage(page({ critics: ['80%', 'POSITIVE', false], audience: ['90%', 'POSITIVE', false], reviews: '"reviewCount":12,', ratings: '"bandedRatingCount":"500+ Verified Ratings",' })))
      .toMatchObject({ counts: { criticReviews: 12, audienceRatings: 500 } })
    expect(parseRtPage(page({ critics: ['80%', 'POSITIVE', false], audience: ['90%', 'POSITIVE', false], reviews: '"ratingCount":"1,204",', ratings: '"ratingCount":87,' })))
      .toMatchObject({ counts: { criticReviews: 1204, audienceRatings: 87 } })
  })
  it('gives null for a count the page does not state or states unreadably, and for the count of a missing score', () => {
    expect(parseRtPage(page({ critics: ['80%', 'POSITIVE', false], audience: ['90%', 'POSITIVE', false], reviews: '', ratings: '"bandedRatingCount":"Verified Ratings",' })))
      .toMatchObject({ counts: { criticReviews: null, audienceRatings: null } })
    expect(parseRtPage(page({ critics: ['', 'POSITIVE', false], audience: ['90%', 'POSITIVE', false] })))
      .toMatchObject({ counts: { criticReviews: null, audienceRatings: 25000 } })
  })
  it('returns null for a page with neither score block', () => {
    expect(parseRtPage('<html>nothing here</html>')).toBeNull()
  })
})

describe('page names', () => {
  it('slugs titles the way Rotten Tomatoes does', () => {
    expect(titleSlug('The Godfather')).toBe('the_godfather')
    expect(titleSlug("Ocean's Eleven")).toBe('oceans_eleven')
    expect(titleSlug('Amélie')).toBe('amelie')
    expect(titleSlug('Fast & Furious: Tokyo Drift')).toBe('fast_and_furious_tokyo_drift')
    expect(titleSlug('???')).toBe('')
  })
  it('tries the bare title, then the title with the year', () => {
    expect(slugCandidates('Cats', 2019)).toEqual(['m/cats', 'm/cats_2019'])
    expect(slugCandidates('Cats', null)).toEqual(['m/cats'])
    expect(slugCandidates('???', 2019)).toEqual([])
  })
  it('accepts a path or a full URL for a manual fix, and nothing else', () => {
    expect(normalizeRtPath('https://www.rottentomatoes.com/m/The_Godfather?x=1')).toBe('m/the_godfather')
    expect(normalizeRtPath('m/the_godfather')).toBe('m/the_godfather')
    expect(normalizeRtPath('/m/the_godfather/')).toBe('m/the_godfather')
    expect(normalizeRtPath('https://evil.example/m/the_godfather')).toBeNull()
    expect(normalizeRtPath('tv/the_wire')).toBeNull()
  })
})

describe('lookUpRt', () => {
  it('finds the page by title', async () => {
    const f = fakeSite({ 'm/the_godfather': godfather })
    expect(await lookUpRt(film(), undefined, { fetch: f })).toMatchObject({ status: 'found', rtPath: 'm/the_godfather', foundBy: 'direct', scores: { tomatometer: 97 }, counts: { criticReviews: 431, audienceRatings: 25000 } })
  })
  it('skips a same-titled page from another year and retries with the year', async () => {
    const f = fakeSite({ 'm/cats': page({ critics: ['90%', 'POSITIVE', false], created: '1981-01-01' }), 'm/cats_2019': page({ critics: ['19%', 'NEGATIVE', false], audience: ['53%', 'NEGATIVE', false], created: '2019-12-20' }) })
    const r = await lookUpRt(film({ tmdbId: 1, title: 'Cats', year: 2019 }), undefined, { fetch: f })
    expect(r).toMatchObject({ status: 'found', rtPath: 'm/cats_2019', scores: { tomatometer: 19, popcornmeter: 53 } })
  })
  it('does not trust a page that gives no release year (m/cats is another film)', async () => {
    const undated = '<script>{"criticsScore":{"likedCount":0,"title":"Tomatometer"},"audienceScore":{"certified":false,"title":"Popcornmeter"}}</script>'
    const f = fakeSite({ 'm/cats': undated, 'm/cats_2019': page({ critics: ['19%', 'NEGATIVE', false], created: '2019-12-20' }) })
    expect(await lookUpRt(film({ tmdbId: 1, title: 'Cats', year: 2019 }), undefined, { fetch: f })).toMatchObject({ rtPath: 'm/cats_2019' })
    expect(await lookUpRt(film({ tmdbId: 1, title: 'Cats', year: 2019 }), undefined, { fetch: fakeSite({ 'm/cats': undated }) })).toMatchObject({ status: 'not_found' })
  })
  it('accepts a page a year off, since release years differ by region and festival', async () => {
    const f = fakeSite({ 'm/the_godfather': page({ critics: ['97%', 'POSITIVE', true], created: '1973-01-01' }) })
    expect((await lookUpRt(film(), undefined, { fetch: f })).status).toBe('found')
  })
  it('falls back to Wikidata when the title slug misses', async () => {
    const f = fakeSite({ 'm/godfather_1972_hd': godfather }, 'https://www.rottentomatoes.com/m/godfather_1972_hd')
    expect(await lookUpRt(film({ title: 'Il Padrino' }), undefined, { fetch: f })).toMatchObject({ status: 'found', rtPath: 'm/godfather_1972_hd', foundBy: 'wikidata' })
  })
  it('records not_found when nothing matches, with no error if every miss was a clean 404', async () => {
    const r = await lookUpRt(film({ title: 'Nope' }), undefined, { fetch: fakeSite({}) })
    expect(r).toEqual({ status: 'not_found', rtPath: null, scores: null, counts: null, foundBy: null, lastError: null })
  })
  it('says why when Wikidata is down, so the miss is not mistaken for a clean one', async () => {
    const r = await lookUpRt(film({ title: 'Nope' }), undefined, { fetch: fakeSite({}, 500) })
    expect(r).toMatchObject({ status: 'not_found', lastError: 'Wikidata HTTP 500' })
  })
  it('reports blocked, and stops looking, when Rotten Tomatoes refuses', async () => {
    const f = fakeSite({ 'm/the_godfather': 403 })
    const r = await lookUpRt(film(), undefined, { fetch: f })
    expect(r).toMatchObject({ status: 'blocked', lastError: 'HTTP 403 from m/the_godfather' })
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('tries a hand-set path first and does not year-check it', async () => {
    const f = fakeSite({ 'm/godfather_restored': page({ critics: ['99%', 'POSITIVE', true], created: '2022-01-01' }) })
    const known: RtKnown = { status: 'not_found', checkedAt: NOW, rtPath: null, manualPath: 'https://www.rottentomatoes.com/m/godfather_restored', attempts: 3 }
    expect(await lookUpRt(film(), known, { fetch: f })).toMatchObject({ status: 'found', rtPath: 'm/godfather_restored', foundBy: 'manual' })
  })
  it('ignores a manual path that is not a Rotten Tomatoes film page', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = fakeSite({ 'm/the_godfather': godfather })
    const known: RtKnown = { status: 'not_found', checkedAt: NOW, rtPath: null, manualPath: 'https://evil.example/x', attempts: 1 }
    expect(await lookUpRt(film(), known, { fetch: f })).toMatchObject({ foundBy: 'direct' })
    expect(f).not.toHaveBeenCalledWith(expect.stringContaining('evil.example'), expect.anything())
    spy.mockRestore()
  })
  it('re-reads the page it found before instead of searching again', async () => {
    const f = fakeSite({ 'm/odd_name': godfather })
    const known: RtKnown = { status: 'found', checkedAt: new Date(NOW.getTime() - 90 * DAY), rtPath: 'm/odd_name', manualPath: null, attempts: 0 }
    expect(await lookUpRt(film(), known, { fetch: f })).toMatchObject({ rtPath: 'm/odd_name' })
    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('wikidataPath', () => {
  it('asks by TMDB id and returns the page path', async () => {
    const f = fakeSite({}, 'm/the_godfather')
    expect(await wikidataPath(238, f)).toBe('m/the_godfather')
    expect(decodeURIComponent(String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]))).toContain('wdt:P4947 "238"')
  })
  it('returns null when Wikidata has no id for the film', async () => {
    expect(await wikidataPath(1, fakeSite({}))).toBeNull()
  })
})

describe('isDue', () => {
  const known = (status: RtKnown['status'], ageDays: number, manualPath: string | null = null): RtKnown =>
    ({ status, checkedAt: new Date(NOW.getTime() - ageDays * DAY), rtPath: null, manualPath, attempts: 0 })
  it('looks up a film never seen', () => expect(isDue(film(), undefined, NOW)).toBe(true))
  it('refreshes a found page weekly until 90 days after release, then never', () => {
    expect(isDue(film({ year: 2026, released: '2026-12-01' }), known('found', 6), NOW)).toBe(false)
    expect(isDue(film({ year: 2026, released: '2026-12-01' }), known('found', 8), NOW)).toBe(true)
    // Not out yet: still settling.
    expect(isDue(film({ year: 2027, released: '2027-02-01' }), known('found', 8), NOW)).toBe(true)
    // 90 days after 2026-09-20 is 2026-12-19: the last day it still counts.
    expect(isDue(film({ year: 2026, released: '2026-09-20' }), known('found', 8), NOW)).toBe(true)
    expect(isDue(film({ year: 2026, released: '2026-09-19' }), known('found', 8), NOW)).toBe(false)
    expect(isDue(film({ year: 1972, released: '1972-03-24' }), known('found', 400), NOW)).toBe(false)
  })
  it('without a release date, refreshes this year\'s and last year\'s films weekly and older ones never', () => {
    expect(isDue(film({ year: 2025 }), known('found', 8), NOW)).toBe(true)
    expect(isDue(film({ year: 2024 }), known('found', 400), NOW)).toBe(false)
  })
  it('with neither a date nor a year (usually not out yet), refreshes a found page weekly', () => {
    expect(isDue(film({ year: null, released: null }), known('found', 6), NOW)).toBe(false)
    expect(isDue(film({ year: null, released: null }), known('found', 8), NOW)).toBe(true)
  })
  it('retries a miss monthly and a refusal daily', () => {
    expect(isDue(film(), known('not_found', 29), NOW)).toBe(false)
    expect(isDue(film(), known('not_found', 31), NOW)).toBe(true)
    expect(isDue(film(), known('blocked', 0.5), NOW)).toBe(false)
    expect(isDue(film(), known('blocked', 1.1), NOW)).toBe(true)
  })
  it('retries a miss that came with an error after a day, not a month', () => {
    const blip = (ageDays: number): RtKnown => ({ ...known('not_found', ageDays), lastError: 'Wikidata HTTP 502' })
    expect(isDue(film(), blip(0.5), NOW)).toBe(false)
    expect(isDue(film(), blip(1.1), NOW)).toBe(true)
  })
  it('reads a found page once more for its counts, however old, and not again once read', () => {
    const old = (countsRead?: boolean): RtKnown => ({ ...known('found', 400), countsRead })
    const settled = film({ year: 1972, released: '1972-03-24' })
    expect(isDue(settled, old(false), NOW)).toBe(true)
    expect(isDue(settled, old(true), NOW)).toBe(false)
    expect(isDue(settled, old(undefined), NOW)).toBe(false)
    // A page checked an hour ago (say the look missed) waits a day before another try.
    expect(isDue(settled, { ...known('found', 1 / 24), countsRead: false }, NOW)).toBe(false)
    expect(isDue(settled, { ...known('found', 1.1), countsRead: false }, NOW)).toBe(true)
  })
  it('tries a freshly supplied manual path at once, unless the film is already found', () => {
    expect(isDue(film(), known('not_found', 1, 'm/x'), NOW)).toBe(true)
    expect(isDue(film(), known('found', 1, 'm/x'), NOW)).toBe(false)
  })
})

/** In-memory RtStore. */
function memoryStore(films: RtFilm[], rows: Record<number, RtKnown> = {}, scored?: RtFilm[]) {
  const saved: RtRecord[] = []
  const store: RtStore = {
    films: async () => films,
    ...(scored && { scored: vi.fn(async (offset: number, limit: number) => scored.slice(offset, offset + limit)) }),
    known: async (ids) => new Map(ids.filter((id) => rows[id]).map((id) => [id, rows[id]])),
    save: async (r) => { saved.push(r) },
  }
  return { store, saved }
}

describe('syncRottenTomatoes', () => {
  const opts = { limit: 100, now: NOW, concurrency: 1, sleep: async () => {} }

  it('looks up only films that are due, in order, and saves each outcome', async () => {
    const films = [film({ tmdbId: 1, title: 'The Godfather' }), film({ tmdbId: 2, title: 'Nope' }), film({ tmdbId: 3, title: 'Done' })]
    const { store, saved } = memoryStore(films, { 3: { status: 'found', checkedAt: NOW, rtPath: 'm/done', manualPath: null, attempts: 0 } })
    const summary = await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(summary).toEqual({ checked: 2, found: 1, notFound: 1, blocked: 0, due: 2, stoppedBy: 'done' })
    expect(saved.map((r) => [r.tmdbId, r.status, r.attempts])).toEqual([[1, 'found', 0], [2, 'not_found', 1]])
  })
  it('re-reads an old found page for its counts, once, and saves them', async () => {
    const { store, saved } = memoryStore([film({ tmdbId: 1, year: 1972, released: '1972-03-24' })], { 1: { status: 'found', checkedAt: new Date(NOW.getTime() - 400 * DAY), rtPath: 'm/the_godfather', manualPath: null, attempts: 0, countsRead: false } })
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ status: 'found', counts: { criticReviews: 431, audienceRatings: 25000 } })
  })
  it('looks up the household\'s films first: watchlist, then history, then Rewind', async () => {
    const { store, saved } = memoryStore([film({ tmdbId: 3, title: 'Rewind pick' }), film({ tmdbId: 1, title: 'Listed' })])
    store.household = async () => [film({ tmdbId: 1, title: 'Listed' }), film({ tmdbId: 2, title: 'Watched' })]
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({}) })
    // Listed is on the watchlist and in Rewind: asked once, at its household place.
    expect(saved.map((r) => r.tmdbId)).toEqual([1, 2, 3])
  })
  it('carries on with Rewind when the household can\'t be read', async () => {
    const { store, saved } = memoryStore([film({ tmdbId: 3, title: 'Rewind pick' })])
    store.household = async () => { throw new Error('store down') }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({}) })
    expect(saved.map((r) => r.tmdbId)).toEqual([3])
  })
  it('counts attempts up for a repeat miss and back to zero when found', async () => {
    const old = { checkedAt: new Date(NOW.getTime() - 40 * DAY), rtPath: null, manualPath: null }
    const { store, saved } = memoryStore([film({ tmdbId: 1, title: 'Nope' }), film({ tmdbId: 2 })], {
      1: { ...old, status: 'not_found', attempts: 2 }, 2: { ...old, status: 'not_found', attempts: 4 },
    })
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(saved.map((r) => r.attempts)).toEqual([3, 0])
  })
  it('keeps a found film as found when a later look misses', async () => {
    const { store, saved } = memoryStore([film({ title: 'Gone', year: 2026, released: '2026-11-01' })], {
      238: { status: 'found', checkedAt: new Date(NOW.getTime() - 8 * DAY), rtPath: 'm/gone', manualPath: null, attempts: 0 },
    })
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({}) })
    expect(saved[0]).toMatchObject({ status: 'found', scores: null })
  })
  it('stops for the night at the first refusal', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, saved } = memoryStore([film({ tmdbId: 1 }), film({ tmdbId: 2 }), film({ tmdbId: 3 })])
    const summary = await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({ 'm/the_godfather': 429 }) })
    expect(summary).toMatchObject({ checked: 1, blocked: 1, stoppedBy: 'blocked' })
    expect(saved).toHaveLength(1)
    spy.mockRestore()
  })
  it('respects the per-run limit and the deadline', async () => {
    const films = [1, 2, 3, 4].map((tmdbId) => film({ tmdbId }))
    const f = fakeSite({ 'm/the_godfather': godfather })
    expect(await syncRottenTomatoes(memoryStore(films).store, { ...opts, limit: 2, fetch: f })).toMatchObject({ checked: 2, stoppedBy: 'limit' })
    expect(await syncRottenTomatoes(memoryStore(films).store, { ...opts, deadline: Date.now() - 1, fetch: f })).toMatchObject({ checked: 0, stoppedBy: 'deadline' })
  })
  it('looks a film up once even if two Rewind years list it', async () => {
    const { store, saved } = memoryStore([film({ tmdbId: 1 }), film({ tmdbId: 1 })])
    await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(saved).toHaveLength(1)
  })
  it('carries on when one film\'s save fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, saved } = memoryStore([film({ tmdbId: 1 }), film({ tmdbId: 2 })])
    const save = vi.fn().mockRejectedValueOnce(new Error('db down')).mockImplementation(async (r: RtRecord) => { saved.push(r) })
    const summary = await syncRottenTomatoes({ ...store, save }, { ...opts, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(summary.checked).toBe(2)
    expect(saved.map((r) => r.tmdbId)).toEqual([2])
    spy.mockRestore()
  })
  it('moves on to the score table after Rewind, skipping films already listed, and fetches their titles', async () => {
    const { store, saved } = memoryStore([film({ tmdbId: 1 })], {}, [{ tmdbId: 1, year: 1972 }, { tmdbId: 2, year: 2019 }])
    const filmInfo = vi.fn(async () => ({ title: 'Cats', year: 2019 }))
    const summary = await syncRottenTomatoes(store, { ...opts, filmInfo, fetch: fakeSite({ 'm/the_godfather': godfather, 'm/cats_2019': page({ critics: ['19%', 'NEGATIVE', false], created: '2019-12-20' }) }) })
    expect(summary).toMatchObject({ checked: 2, found: 2, due: 2 })
    expect(filmInfo).toHaveBeenCalledTimes(1)
    expect(filmInfo).toHaveBeenCalledWith(2)
    expect(saved.map((r) => [r.tmdbId, r.rtPath])).toEqual([[1, 'm/the_godfather'], [2, 'm/cats_2019']])
  })
  it('reads the score table only until the night is full', async () => {
    const scored = Array.from({ length: SCORED_PAGE * 3 }, (_, i) => ({ tmdbId: 1000 + i, year: 2020 }))
    const { store } = memoryStore([], {}, scored)
    await syncRottenTomatoes(store, { ...opts, limit: 10, filmInfo: async () => null, fetch: fakeSite({}) })
    expect(store.scored).toHaveBeenCalledTimes(1)
  })
  it('falls back to Wikidata when TMDB has no title for a film', async () => {
    const { store, saved } = memoryStore([], {}, [{ tmdbId: 238, year: 1972 }])
    await syncRottenTomatoes(store, { ...opts, filmInfo: async () => null, fetch: fakeSite({ 'm/godfather': godfather }, 'm/godfather') })
    expect(saved[0]).toMatchObject({ status: 'found', foundBy: 'wikidata' })
  })
  it('skips a film for tonight when the title lookup fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, saved } = memoryStore([], {}, [{ tmdbId: 5, year: 2020 }])
    const summary = await syncRottenTomatoes(store, { ...opts, filmInfo: async () => { throw new Error('TMDB down') }, fetch: fakeSite({}) })
    expect(saved).toEqual([])
    // Not a lookup, so it doesn't use up one of the night's.
    expect(summary.checked).toBe(0)
    spy.mockRestore()
  })
  it('reads no score-table films when it cannot fetch their titles', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, saved } = memoryStore([], {}, [{ tmdbId: 5, year: 2020 }])
    const summary = await syncRottenTomatoes(store, { ...opts, fetch: fakeSite({}) })
    expect(store.scored).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ checked: 0, due: 0 })
    expect(saved).toEqual([])
    spy.mockRestore()
  })
})

describe('tmdbFilmInfo', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = (status: number, body: unknown = {}) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status < 400, status, json: async () => body })))
  it('reads the title and release year', async () => {
    stub(200, { title: 'Cats', release_date: '2019-12-20' })
    expect(await tmdbFilmInfo('t')(536869)).toEqual({ title: 'Cats', year: 2019 })
  })
  it('gives null for a film TMDB does not know, and a null year when it has no date', async () => {
    stub(404)
    expect(await tmdbFilmInfo('t')(1)).toBeNull()
    stub(200, { title: 'Untitled', release_date: '' })
    expect(await tmdbFilmInfo('t')(1)).toEqual({ title: 'Untitled', year: null })
  })
  it('throws on any other failure, so the film is tried again another night', async () => {
    stub(500)
    await expect(tmdbFilmInfo('t')(1)).rejects.toThrow()
  })
})

describe('rtOnDemand', () => {
  const info = vi.fn(async (id: number) => (id === 238 ? { title: 'The Godfather', year: 1972 } : { title: 'Nope', year: 2022 }))
  const scores = { tomatometer: 50, popcornmeter: 80, criticsSentiment: 'NEGATIVE', audienceSentiment: 'POSITIVE', certifiedFresh: false, verifiedHot: false } as const
  const at = (ageDays: number) => new Date(NOW.getTime() - ageDays * DAY)

  it('answers from the table, looks up films it has never seen, and saves what it finds', async () => {
    const { store, saved } = memoryStore([], {
      1: { status: 'found', checkedAt: at(1), rtPath: 'm/one', manualPath: null, attempts: 0, scores },
      2: { status: 'not_found', checkedAt: at(1), rtPath: null, manualPath: null, attempts: 1 },
      3: { status: 'blocked', checkedAt: at(0.1), rtPath: null, manualPath: null, attempts: 1 },
    })
    const answers = await rtOnDemand(store, [1, 2, 3, 238], { now: NOW, filmInfo: info, fetch: fakeSite({ 'm/the_godfather': godfather }) })
    expect(answers.get(1)).toEqual(scores)
    expect(answers.get(2)).toBeNull()
    // A film Rotten Tomatoes refused us on is left out until the nightly run gets back to it.
    expect(answers.has(3)).toBe(false)
    expect(answers.get(238)).toMatchObject({ tomatometer: 97, popcornmeter: 98 })
    expect(saved.map((r) => [r.tmdbId, r.status, r.rtPath])).toEqual([[238, 'found', 'm/the_godfather']])
  })
  it('leaves out an error miss that is not yet due, and does not retry a failing hand-set path on every request', async () => {
    const { store, saved } = memoryStore([], {
      1: { status: 'not_found', checkedAt: at(0.5), rtPath: null, manualPath: null, attempts: 1, lastError: 'Wikidata HTTP 502' },
      2: { status: 'not_found', checkedAt: at(1), rtPath: null, manualPath: 'm/broken', attempts: 4 },
    })
    const answers = await rtOnDemand(store, [1, 2], { now: NOW, filmInfo: info, fetch: fakeSite({}) })
    expect(answers.has(1)).toBe(false)
    expect(answers.get(2)).toBeNull()
    expect(saved).toEqual([])
  })
  it('answers a page with neither score as null, like the table does', async () => {
    const empty = page({ critics: ['', 'POSITIVE', false] })
    const answers = await rtOnDemand(memoryStore([]).store, [238], { now: NOW, filmInfo: info, fetch: fakeSite({ 'm/the_godfather': empty }) })
    expect(answers.get(238)).toBeNull()
  })
  it('looks nothing up on the site without a title lookup', async () => {
    const f = fakeSite({})
    const answers = await rtOnDemand(memoryStore([]).store, [238], { now: NOW, fetch: f })
    expect(answers.size).toBe(0)
    expect(f).not.toHaveBeenCalled()
  })
  it('records a miss as null and retries a miss that is due', async () => {
    const { store, saved } = memoryStore([], { 9: { status: 'not_found', checkedAt: at(31), rtPath: null, manualPath: null, attempts: 2 } })
    const answers = await rtOnDemand(store, [9], { now: NOW, filmInfo: info, fetch: fakeSite({}) })
    expect(answers.get(9)).toBeNull()
    expect(saved[0]).toMatchObject({ tmdbId: 9, status: 'not_found', attempts: 3 })
  })
  it('saves a miss that came with an error but leaves the film out, since it may still have a page', async () => {
    const { store, saved } = memoryStore([])
    const answers = await rtOnDemand(store, [238], { now: NOW, filmInfo: info, fetch: fakeSite({ 'm/the_godfather': 500 }, 502) })
    expect(answers.has(238)).toBe(false)
    expect(saved[0]).toMatchObject({ status: 'not_found', lastError: expect.any(String) })
  })
  it(`looks up at most ${ON_DEMAND_MAX} new films a request and leaves the rest out`, async () => {
    const ids = Array.from({ length: ON_DEMAND_MAX + 3 }, (_, i) => i + 1)
    const answers = await rtOnDemand(memoryStore([]).store, ids, { now: NOW, filmInfo: info, fetch: fakeSite({}) })
    expect(answers.size).toBe(ON_DEMAND_MAX)
  })
  it('starts no lookups past the deadline', async () => {
    const answers = await rtOnDemand(memoryStore([]).store, [1, 2], { now: NOW, filmInfo: info, deadline: Date.now() - 1, fetch: fakeSite({}) })
    expect(answers.size).toBe(0)
  })
  it('stops at a refusal without saving it, and leaves the film out', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, saved } = memoryStore([])
    const answers = await rtOnDemand(store, [238], { now: NOW, filmInfo: info, fetch: fakeSite({ 'm/the_godfather': 403 }) })
    expect(answers.size).toBe(0)
    expect(saved).toEqual([])
    spy.mockRestore()
  })
  it('shares one budget across calls: lookups spend it, and a refusal stops every later call', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const budget = { left: 3, halted: false }
    const first = await rtOnDemand(memoryStore([]).store, [1, 2], { now: NOW, filmInfo: info, fetch: fakeSite({}), budget })
    const second = await rtOnDemand(memoryStore([]).store, [3, 4], { now: NOW, filmInfo: info, fetch: fakeSite({}), budget })
    expect([first.size, second.size, budget.left]).toEqual([2, 1, 0])

    const refused = { left: 5, halted: false }
    await rtOnDemand(memoryStore([]).store, [238], { now: NOW, filmInfo: info, fetch: fakeSite({ 'm/the_godfather': 403 }), budget: refused, concurrency: 1 })
    const site = fakeSite({})
    const after = await rtOnDemand(memoryStore([]).store, [5], { now: NOW, filmInfo: info, fetch: site, budget: refused })
    expect(refused.halted).toBe(true)
    expect(after.size).toBe(0)
    expect(site).not.toHaveBeenCalled()
    spy.mockRestore()
  })
  it('leaves a film out when its title lookup fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const answers = await rtOnDemand(memoryStore([]).store, [5], { now: NOW, filmInfo: async () => { throw new Error('TMDB down') }, fetch: fakeSite({}) })
    expect(answers.size).toBe(0)
    spy.mockRestore()
  })
})
