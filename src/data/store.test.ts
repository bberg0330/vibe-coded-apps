import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  loadStore, getStoreSnapshot, applyRemoteOp, resetStoreForTests, StoreUnavailableError,
} from './store'
import { emptyStore } from '../types'
import { setSnapshotBackendForTests, type SavedHousehold, type SnapshotBackend } from './offlineSnapshot'
import { isOffline, setOffline } from './connection'
import { getCachedScores, resetScoresForTests } from './scores'
import type { WatchEntry } from '../types'

const entry = (title: string): WatchEntry => ({
  watchedAt: '2026-08-08T20:00:00.000Z',
  movie: { tmdbId: 1, title, year: 1998, posterPath: null, tomatometer: 90, popcornmeter: null },
  discoveredVia: null,
})

function stubJson(body: unknown, ok = true) {
  const f = vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => body })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => {
  resetStoreForTests()
})

describe('loadStore', () => {
  it('fetches the store and exposes it synchronously afterwards', async () => {
    const server = { ...emptyStore(), history: [entry('Rushmore')] }
    stubJson(server)

    await loadStore()

    expect(getStoreSnapshot().history[0].movie.title).toBe('Rushmore')
  })

  it('requests the store endpoint', async () => {
    const f = stubJson(emptyStore())
    await loadStore()
    expect(f.mock.calls[0][0]).toBe('/api/store')
  })

  it('throws StoreUnavailableError when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
  })

  it('throws StoreUnavailableError on a non-ok response', async () => {
    stubJson({ error: 'boom' }, false)
    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
  })

  it('throws StoreUnavailableError instead of assigning a malformed body', async () => {
    stubJson({ not: 'a store' })
    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
    // The bad body must not have been adopted as the snapshot.
    expect(getStoreSnapshot()).toEqual(emptyStore())
  })
})

describe('loadStore tolerates a pre-migration row missing nowWatching', () => {
  it('accepts a body with no nowWatching field, defaulting it to []', async () => {
    // Simulates a deploy landing before the Supabase `now_watching` column
    // migration is applied: the row is otherwise a valid Store shape, just
    // missing that field entirely.
    stubJson({ version: 2, history: [], enabledServices: [] })

    await loadStore()

    expect(getStoreSnapshot().nowWatching).toEqual([])
  })

  it('still rejects a body missing a genuinely required field (history)', async () => {
    stubJson({ version: 2, enabledServices: [], nowWatching: [] })

    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
  })
})

describe('applyRemoteOp', () => {
  it('posts the operation and adopts the server response as truth', async () => {
    const updated = { ...emptyStore(), history: [entry('Rushmore')] }
    const f = stubJson(updated)

    await applyRemoteOp({ type: 'logWatch', entry: entry('Rushmore') })

    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/store')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body).type).toBe('logWatch')
    expect(getStoreSnapshot().history).toHaveLength(1)
  })

  it('leaves the snapshot unchanged when the write fails', async () => {
    resetStoreForTests({ ...emptyStore(), history: [entry('Existing')] })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    await expect(
      applyRemoteOp({ type: 'logWatch', entry: entry('New') }),
    ).rejects.toThrow()

    expect(getStoreSnapshot().history.map((e) => e.movie.title)).toEqual(['Existing'])
  })

  it('surfaces the server error message on a rejected operation', async () => {
    stubJson({ error: 'Refusing to seed a store that already has history' }, false)

    await expect(
      applyRemoteOp({ type: 'seed', history: [], enabledServices: [] }),
    ).rejects.toThrow(/Refusing to seed/)
  })

  it('throws StoreUnavailableError instead of assigning a malformed body', async () => {
    resetStoreForTests({ ...emptyStore(), history: [entry('Existing')] })
    stubJson({ history: [] }) // missing enabledServices

    await expect(
      applyRemoteOp({ type: 'logWatch', entry: entry('New') }),
    ).rejects.toBeInstanceOf(StoreUnavailableError)
    // The bad body must not have been adopted as the snapshot.
    expect(getStoreSnapshot().history.map((e) => e.movie.title)).toEqual(['Existing'])
  })
})

describe('getStoreSnapshot', () => {
  it('returns an empty store before loading rather than throwing', () => {
    expect(getStoreSnapshot()).toEqual(emptyStore())
  })

  it('returns a copy, so a caller mutating it cannot corrupt the cache', async () => {
    stubJson({ ...emptyStore(), history: [entry('Rushmore')] })
    await loadStore()

    getStoreSnapshot().history.push(entry('Injected'))

    expect(getStoreSnapshot().history).toHaveLength(1)
  })
})

describe('applyRemoteOp with parallel ops', () => {
  it('keeps the newer snapshot when an older response arrives last', async () => {
    const newer = { ...emptyStore(), revision: 2, history: [entry('Rushmore'), entry('Heat')] }
    const older = { ...emptyStore(), revision: 1, history: [entry('Rushmore')] }
    stubJson(newer)
    await applyRemoteOp({ type: 'logWatch', entry: entry('Heat') })
    stubJson(older)
    await applyRemoteOp({ type: 'logWatch', entry: entry('Rushmore') })

    expect(getStoreSnapshot().revision).toBe(2)
    expect(getStoreSnapshot().history).toHaveLength(2)
  })

  it('adopts every response when the server sends no revision (a store from before revisions)', async () => {
    stubJson({ ...emptyStore(), history: [entry('Rushmore'), entry('Heat')] })
    await applyRemoteOp({ type: 'logWatch', entry: entry('Heat') })
    stubJson({ ...emptyStore(), history: [entry('Rushmore')] })
    await applyRemoteOp({ type: 'logWatch', entry: entry('Rushmore') })

    expect(getStoreSnapshot().history).toHaveLength(1)
  })
})

describe('offline', () => {
  function memoryBackend(held: SavedHousehold | null): SnapshotBackend & { held: SavedHousehold | null } {
    const b = {
      held,
      get: async () => b.held,
      put: async (v: SavedHousehold) => { b.held = v },
      remove: async () => { b.held = null },
    }
    return b
  }
  const saved = (): SavedHousehold => ({
    store: { ...emptyStore(), history: [entry('Rushmore')] },
    scores: { '1': { critic: 91 } },
    savedAt: '2026-12-20T20:00:00.000Z',
  })

  beforeEach(() => { resetScoresForTests() })
  afterEach(() => { setSnapshotBackendForTests(null); setOffline(false); vi.useRealTimers(); localStorage.clear() })

  it('opens on the saved household copy when the server cannot be reached', async () => {
    setSnapshotBackendForTests(memoryBackend(saved()))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    await loadStore()

    expect(getStoreSnapshot().history[0].movie.title).toBe('Rushmore')
    expect(getCachedScores(1)).toEqual({ critic: 91 })
    expect(isOffline()).toBe(true)
  })

  it('still fails on a device with nothing saved', async () => {
    setSnapshotBackendForTests(memoryBackend(null))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
  })

  it('does not fall back to the copy when the server answers with an error', async () => {
    setSnapshotBackendForTests(memoryBackend(saved()))
    stubJson({ error: 'boom' }, false)
    await expect(loadStore()).rejects.toBeInstanceOf(StoreUnavailableError)
    expect(isOffline()).toBe(false)
  })

  it('saves what the server returns, with the scores, for next time', async () => {
    vi.useFakeTimers()
    localStorage.setItem('mn.session', 'token')
    const backend = memoryBackend(null)
    setSnapshotBackendForTests(backend)
    stubJson({ ...emptyStore(), history: [entry('Heat')] })

    await loadStore()
    await vi.advanceTimersByTimeAsync(2000)

    expect(backend.held?.store.history[0].movie.title).toBe('Heat')
  })

  it('does not save an answer that lands after the device locked', async () => {
    vi.useFakeTimers()
    localStorage.removeItem('mn.session')
    const backend = memoryBackend(null)
    setSnapshotBackendForTests(backend)
    stubJson({ ...emptyStore(), history: [entry('Heat')] })

    await loadStore()
    await vi.advanceTimersByTimeAsync(2000)

    expect(backend.held).toBeNull()
  })

  it('never writes the saved copy back over itself while offline', async () => {
    vi.useFakeTimers()
    const backend = memoryBackend(saved())
    setSnapshotBackendForTests(backend)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const before = backend.held

    await loadStore()
    await vi.advanceTimersByTimeAsync(5000)

    expect(backend.held).toBe(before)
  })

  it('marks a failed write as offline, and the next answer clears it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(applyRemoteOp({ type: 'undoLastWatch', tmdbId: 1 })).rejects.toBeInstanceOf(StoreUnavailableError)
    expect(isOffline()).toBe(true)

    stubJson(emptyStore())
    await applyRemoteOp({ type: 'undoLastWatch', tmdbId: 1 })
    expect(isOffline()).toBe(false)
  })
})
