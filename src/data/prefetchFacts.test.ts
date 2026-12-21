import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WatchlistEntry } from '../types'
import { prefetchWatchlistFacts } from './prefetchFacts'

const entry = (tmdbId: number, addedAt: string): WatchlistEntry => ({
  addedAt, profileId: 'laura', movie: { tmdbId, title: `F${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

describe('prefetchWatchlistFacts', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('requestIdleCallback', undefined) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  const lookups = () => ({ providers: vi.fn().mockResolvedValue({}), genres: vi.fn().mockResolvedValue([]) })

  it('waits for idle time, then looks up services and genres, newest film first', async () => {
    const l = lookups()
    prefetchWatchlistFacts([entry(1, '2026-01-01T00:00:00Z'), entry(2, '2026-03-01T00:00:00Z')], l, 1)
    expect(l.providers).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(l.providers.mock.calls.map((c) => c[0])).toEqual([2, 1])
    expect(l.genres.mock.calls.map((c) => c[0])).toEqual([2, 1])
  })

  it('does a few films at a time, waiting for each batch', async () => {
    let release: () => void = () => {}
    const l = { providers: vi.fn(() => new Promise<void>((r) => { release = r })), genres: vi.fn().mockResolvedValue([]) }
    prefetchWatchlistFacts([entry(1, '2026-03-01T00:00:00Z'), entry(2, '2026-02-01T00:00:00Z')], l, 1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(l.providers).toHaveBeenCalledTimes(1)
    release(); await flush()
    expect(l.providers).toHaveBeenCalledTimes(2)
  })

  it('skips failed lookups and carries on', async () => {
    const l = { providers: vi.fn().mockRejectedValue(new Error('down')), genres: vi.fn().mockRejectedValue(new Error('down')) }
    prefetchWatchlistFacts([entry(1, '2026-03-01T00:00:00Z'), entry(2, '2026-02-01T00:00:00Z')], l, 1)
    await vi.advanceTimersByTimeAsync(2000); await flush()
    expect(l.providers).toHaveBeenCalledTimes(2)
  })

  it('does nothing when stopped before idle time', async () => {
    const l = lookups()
    prefetchWatchlistFacts([entry(1, '2026-03-01T00:00:00Z')], l)()
    await vi.advanceTimersByTimeAsync(5000)
    expect(l.providers).not.toHaveBeenCalled()
  })

  it('holds back offline and when the device asks to save data', async () => {
    const l = lookups()
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    prefetchWatchlistFacts([entry(1, '2026-03-01T00:00:00Z')], l)
    await vi.advanceTimersByTimeAsync(2000)
    vi.stubGlobal('navigator', { onLine: true, connection: { saveData: true } })
    prefetchWatchlistFacts([entry(1, '2026-03-01T00:00:00Z')], l)
    await vi.advanceTimersByTimeAsync(2000)
    expect(l.providers).not.toHaveBeenCalled()
  })
})
