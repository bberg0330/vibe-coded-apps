import { describe, it, expect } from 'vitest'
import { applyOp } from './storeReducer'
import { emptyStore, type Store, type WatchEntry } from '../types'

const movie = { tmdbId: 1, title: 'Heat', year: 1995, posterPath: null, tomatometer: null, popcornmeter: null }
const at = (d: string) => `2026-12-0${d}T20:00:00.000Z`
const entry = (watchedAt: string | null, extra: Partial<WatchEntry> = {}): WatchEntry => ({ watchedAt, movie, discoveredVia: null, ...extra })
const store = (history: WatchEntry[]): Store => ({ ...emptyStore(), history })

describe('applyOp: ratings and picks', () => {
  it('a ✓ rewatch starts with earlier ratings; a logged film does not', () => {
    const s = store([entry(at('1'), { pickedBy: 'laura', ratings: { laura: 'love', brian: 'notWatched' } })])
    const tonight = applyOp(s, { type: 'logWatch', entry: entry(at('7'), { pickedBy: 'brian' }) })
    expect(tonight.history[1].ratings).toEqual({ laura: 'love' })
    const logged = applyOp(s, { type: 'logWatch', entry: entry(at('7')) })
    expect(logged.history[1].ratings).toBeUndefined()
  })

  it('rateWatch sets and clears one profile on one viewing', () => {
    let s = store([entry(at('1')), entry(at('5'))])
    s = applyOp(s, { type: 'rateWatch', tmdbId: 1, watchedAt: at('5'), profileId: 'laura', rating: 'up' })
    expect(s.history[0].ratings).toBeUndefined()
    expect(s.history[1].ratings).toEqual({ laura: 'up' })
    s = applyOp(s, { type: 'rateWatch', tmdbId: 1, watchedAt: at('5'), profileId: 'laura', rating: null })
    expect(s.history[1].ratings).toEqual({})
  })

  it('rateWatch ignores a value that is not a rating', () => {
    const s = store([entry(at('1'))])
    const bad = { type: 'rateWatch', tmdbId: 1, watchedAt: at('1'), profileId: 'laura', rating: 'meh' } as never
    expect(applyOp(s, bad)).toBe(s)
  })

  it('rateWatch works on a Seen before entry (watchedAt null)', () => {
    const s = applyOp(store([entry(null)]), { type: 'rateWatch', tmdbId: 1, watchedAt: null, profileId: 'brian', rating: 'down' })
    expect(s.history[0].ratings).toEqual({ brian: 'down' })
  })

  it('setPickedBy changes the picker of that night only', () => {
    const s = applyOp(store([entry(at('1'), { pickedBy: 'laura' }), entry(at('5'), { pickedBy: 'laura' })]),
      { type: 'setPickedBy', tmdbId: 1, watchedAt: at('5'), profileId: 'brian' })
    expect(s.history.map((e) => e.pickedBy)).toEqual(['laura', 'brian'])
  })

  it('setPickedBy null removes the pick (Undo after adding one)', () => {
    const s = applyOp(store([entry(at('1'), { pickedBy: 'laura' })]),
      { type: 'setPickedBy', tmdbId: 1, watchedAt: at('1'), profileId: null })
    expect(s.history[0]).not.toHaveProperty('pickedBy')
  })

  it('ignores ops for unknown profiles or a malformed watch list', () => {
    const s = store([entry(at('1'), { pickedBy: 'laura' })])
    expect(applyOp(s, { type: 'rateWatch', tmdbId: 1, watchedAt: at('1'), profileId: 'mallory', rating: 'up' })).toBe(s)
    expect(applyOp(s, { type: 'setPickedBy', tmdbId: 1, watchedAt: at('1'), profileId: 'mallory' })).toBe(s)
    expect(applyOp(s, { type: 'dismissRatingPrompt', profileId: 'laura', watches: 'x' } as never)).toBe(s)
  })

  it('setRuntime saves a positive runtime only', () => {
    const s = store([entry(at('1'))])
    expect(applyOp(s, { type: 'setRuntime', tmdbId: 1, watchedAt: at('1'), runtimeMin: 170 }).history[0].runtimeMin).toBe(170)
    expect(applyOp(s, { type: 'setRuntime', tmdbId: 1, watchedAt: at('1'), runtimeMin: 0 })).toBe(s)
  })

  it('dismissRatingPrompt records the profile once', () => {
    let s = store([entry(at('1'), { pickedBy: 'laura' })])
    const op = { type: 'dismissRatingPrompt' as const, profileId: 'laura', watches: [{ tmdbId: 1, watchedAt: at('1') }] }
    s = applyOp(applyOp(s, op), op)
    expect(s.history[0].ratingPromptDone).toEqual(['laura'])
  })

  it('dismissRatingPrompt marks a Seen before entry (the sweep’s Skip)', () => {
    const s = applyOp(store([entry(null)]), { type: 'dismissRatingPrompt', profileId: 'brian', watches: [{ tmdbId: 1, watchedAt: null }] })
    expect(s.history[0].ratingPromptDone).toEqual(['brian'])
  })
})
