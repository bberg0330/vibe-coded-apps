import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LIST_RULE, getRecommendationsFor, peekRecommendations, prefetchRecommendations } from './recommendations'
import { LIST_FRESH_MS, resetRecommendationCache } from './recommendationCache'
import { rememberList } from './rememberedLists'
import { getRecentlyWatchedBy, getAllWatchingTonight } from './watching'
import { getHistory, getSeenBefore, type DatedWatch } from './history'
import type { Movie, WatchingEntry } from '../types'

vi.mock('./watching', () => ({
  getRecentlyWatchedBy: vi.fn(),
  getAllWatchingTonight: vi.fn(),
}))
vi.mock('./history', () => ({
  getHistory: vi.fn(),
  getSeenBefore: vi.fn(),
}))

const entryMovie = (tmdbId: number) =>
  ({ tmdbId, title: `Movie ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })

const watchEntry = (tmdbId: number): DatedWatch =>
  ({ watchedAt: '2026-01-01T00:00:00.000Z', movie: entryMovie(tmdbId), discoveredVia: null })

const watchingEntry = (tmdbId: number): WatchingEntry =>
  ({ startedAt: '2026-01-01T00:00:00.000Z', profileId: 'someone-else', movie: entryMovie(tmdbId), discoveredVia: null })

const item = (tmdbId: number): Movie & { viaActors: [] } => ({
  tmdbId, title: `Movie ${tmdbId}`, year: 2000, posterPath: null, popularity: 1,
  tomatometer: 80, popcornmeter: 80, availability: { streaming: [], rent: [] }, overview: null, viaActors: [],
})

function serve(ids: number[], ok = true) {
  const f = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 502, json: async () => ({ items: ids.map(item) }) })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getRecentlyWatchedBy).mockReturnValue(null)
  vi.mocked(getHistory).mockReturnValue([])
  vi.mocked(getSeenBefore).mockReturnValue([])
  vi.mocked(getAllWatchingTonight).mockReturnValue([])
})

describe('getRecommendationsFor', () => {
  it('returns null without calling the server when there is no source film', async () => {
    const f = serve([])

    expect(await getRecommendationsFor('laura')).toBeNull()
    expect(f).not.toHaveBeenCalled()
  })

  it("asks the server for the source film's shared list", async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    const f = serve([200])

    const result = await getRecommendationsFor('laura')

    expect(f.mock.calls[0][0]).toBe('/api/recommendations?source=100&rule=overall-8-similar-films')
    expect(result?.source.tmdbId).toBe(100)
    expect(result?.items.map((m) => m.tmdbId)).toEqual([200])
  })

  it('falls back to the most recent household history entry as the source', async () => {
    vi.mocked(getHistory).mockReturnValue([watchEntry(150)])
    serve([])

    expect((await getRecommendationsFor('laura'))?.source.tmdbId).toBe(150)
  })

  it('drops films marked "seen before" from Rewind too', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    vi.mocked(getSeenBefore).mockReturnValue([{ ...watchEntry(300), watchedAt: null }])
    serve([300, 301])

    expect((await getRecommendationsFor('laura'))?.items.map((m) => m.tmdbId)).toEqual([301])
  })

  it('drops films the household has already watched, in history or tonight', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    vi.mocked(getHistory).mockReturnValue([watchEntry(200)])
    vi.mocked(getAllWatchingTonight).mockReturnValue([watchingEntry(201)])
    serve([200, 201, 202])

    expect((await getRecommendationsFor('laura'))?.items.map((m) => m.tmdbId)).toEqual([202])
  })

  it('keeps the top 20 of the shared list, in order', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    const ids = Array.from({ length: 24 }, (_, i) => 300 + i)
    serve(ids)

    expect((await getRecommendationsFor('laura'))?.items.map((m) => m.tmdbId)).toEqual(ids.slice(0, 20))
  })

  it('rejects when the server fails, so the carousel stays hidden', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    serve([], false)

    await expect(getRecommendationsFor('laura')).rejects.toThrow()
  })

  it('reorders the list with the household’s ratings of each actor’s films', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    vi.mocked(getHistory).mockReturnValue([{ watchedAt: '2026-01-01T20:00:00Z', discoveredVia: null, ratings: { laura: 'love' },
      movie: { tmdbId: 900, title: 'Loved', year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } }])
    const actor = { tmdbId: 7, name: 'A', character: null, profilePath: null }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
      items: [item(200), { ...item(300), viaActors: [actor] }], actorFilms: { 7: [900, 300] },
    }) }))
    const result = await getRecommendationsFor('laura')
    expect(result?.items.map((m) => m.tmdbId)).toEqual([300, 200])
  })

  it('gives each film a one-line reason: the household’s taste, else its cast, else the source film', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    vi.mocked(getHistory).mockReturnValue([{ watchedAt: '2026-01-01T20:00:00Z', discoveredVia: null, ratings: { laura: 'love' },
      movie: { tmdbId: 900, title: 'Rushmore', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null } }])
    const actor = { tmdbId: 7, name: 'Bill Murray', character: null, profilePath: null }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({
      items: [item(200), { ...item(300), viaActors: [actor] }], actorFilms: { 7: [900, 300] },
    }) }))
    const result = await getRecommendationsFor('laura')
    expect(result?.items.map((m) => [m.tmdbId, m.reason])).toEqual([
      [300, 'Laura loved Rushmore with Bill Murray'],
      [200, 'Similar to Movie 100'],
    ])
  })
})

describe('the held list', () => {
  beforeEach(() => { vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100)) })

  it('asks the server once for a source film, however many times it is read', async () => {
    const f = serve([200, 300])
    await getRecommendationsFor('laura')
    await getRecommendationsFor('laura')
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('shares one request between an early prefetch and the screen asking', async () => {
    const f = serve([200])
    prefetchRecommendations('laura')
    const result = await getRecommendationsFor('laura')
    expect(f).toHaveBeenCalledTimes(1)
    expect(result?.items.map((m) => m.tmdbId)).toEqual([200])
  })

  it('peeks only once the list has arrived', async () => {
    serve([200])
    expect(peekRecommendations('laura')).toBeNull()
    await getRecommendationsFor('laura')
    expect(peekRecommendations('laura')?.items.map((m) => m.tmdbId)).toEqual([200])
  })

  it('drops a film that was watched since, without asking the server again', async () => {
    const f = serve([200, 300])
    await getRecommendationsFor('laura')

    vi.mocked(getHistory).mockReturnValue([watchEntry(200)])
    const again = await getRecommendationsFor('laura')

    expect(again?.items.map((m) => m.tmdbId)).toEqual([300])
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('asks again for a different source film', async () => {
    const f = serve([200])
    await getRecommendationsFor('laura')
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(101))
    await getRecommendationsFor('laura')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('never holds a failure: the next read asks again', async () => {
    serve([], false)
    await expect(getRecommendationsFor('laura')).rejects.toThrow()
    expect(peekRecommendations('laura')).toBeNull()

    const f = serve([200])
    expect((await getRecommendationsFor('laura'))?.items.map((m) => m.tmdbId)).toEqual([200])
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('never holds an answer without a list', async () => {
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ results: [] }) }))

    await expect(getRecommendationsFor('laura')).rejects.toThrow()
    expect(peekRecommendations('laura')).toBeNull()
  })

  it('ignores a failed prefetch', async () => {
    serve([], false)
    expect(() => prefetchRecommendations('laura')).not.toThrow()
    await new Promise((r) => setTimeout(r, 0))
  })

  it('asks again once the held list is ten minutes old', async () => {
    vi.useFakeTimers()
    try {
      const f = serve([200])
      await getRecommendationsFor('laura')
      vi.advanceTimersByTime(LIST_FRESH_MS + 1000)
      await getRecommendationsFor('laura')
      expect(f).toHaveBeenCalledTimes(2)
      expect(peekRecommendations('laura')).not.toBeNull()
    } finally { vi.useRealTimers() }
  })
})

describe('the list remembered between launches', () => {
  /** A relaunch, as far as the in-memory cache goes. */
  const forgetMemory = () => resetRecommendationCache()

  beforeEach(() => {
    localStorage.setItem('mn.session', 'token')
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(100))
  })

  it('peeks at the remembered list until the fresh one arrives, minus what was watched since', async () => {
    serve([200, 201])
    await getRecommendationsFor('laura')
    forgetMemory()
    vi.mocked(getHistory).mockReturnValue([watchEntry(200)])
    expect(peekRecommendations('laura')?.items.map((m) => m.tmdbId)).toEqual([201])

    const f = serve([300])
    await getRecommendationsFor('laura')
    expect(f).toHaveBeenCalledTimes(1)
    expect(peekRecommendations('laura')?.items.map((m) => m.tmdbId)).toEqual([300])
  })

  it('is not used for another film or another profile', async () => {
    serve([200])
    await getRecommendationsFor('laura')
    forgetMemory()

    expect(peekRecommendations('brian')).toBeNull()
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(101))
    expect(peekRecommendations('laura')).toBeNull()
  })

  it('is not kept when the answer lands after the device locked', async () => {
    serve([200])
    const asked = getRecommendationsFor('laura')
    localStorage.removeItem('mn.session')
    await asked
    forgetMemory()

    expect(peekRecommendations('laura')).toBeNull()
  })

  it('is not replaced by a late answer for the film before', async () => {
    let answerFirst!: (v: unknown) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise((resolve) => { answerFirst = resolve })))
    const first = getRecommendationsFor('laura')
    vi.mocked(getRecentlyWatchedBy).mockReturnValue(watchingEntry(101))
    serve([300])
    await getRecommendationsFor('laura')
    answerFirst({ ok: true, status: 200, json: async () => ({ items: [item(200)] }) })
    await first
    forgetMemory()

    expect(peekRecommendations('laura')?.items.map((m) => m.tmdbId)).toEqual([300])
  })

  it.each([{ films: [] }, { items: [{ tmdbId: 1 }] }, { items: [null] }])('ignores a saved record it cannot read: %j', (saved) => {
    rememberList('laura', `100:${LIST_RULE}`, saved)
    expect(peekRecommendations('laura')).toBeNull()
  })
})
