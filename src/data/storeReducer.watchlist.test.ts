import { describe, it, expect } from 'vitest'
import { applyOp } from './storeReducer'
import { emptyStore, type WatchlistEntry } from '../types'

const entry = (tmdbId: number): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura',
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})

describe('applyOp: setWatchlistRuntime', () => {
  it('saves a runtime (or null) on that film only', () => {
    const s = { ...emptyStore(), watchlist: [entry(1), entry(2)] }
    const next = applyOp(s, { type: 'setWatchlistRuntime', tmdbId: 2, runtimeMin: 95 })
    expect(next.watchlist.map((e) => e.runtimeMin)).toEqual([undefined, 95])
    expect(applyOp(next, { type: 'setWatchlistRuntime', tmdbId: 2, runtimeMin: null }).watchlist[1].runtimeMin).toBeNull()
  })
  it('is a no-op for a film no longer on the list', () => {
    const s = { ...emptyStore(), watchlist: [entry(1)] }
    expect(applyOp(s, { type: 'setWatchlistRuntime', tmdbId: 9, runtimeMin: 95 }).watchlist).toEqual(s.watchlist)
  })
})
