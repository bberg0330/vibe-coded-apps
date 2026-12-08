import { describe, it, expect } from 'vitest'
import { streamableOnly } from './pickForUs'
import type { WatchlistEntry } from '../types'

const e = (tmdbId: number) => ({ addedAt: '', profileId: 'b', movie: { tmdbId, title: String(tmdbId), year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } }) as WatchlistEntry

describe('streamableOnly', () => {
  const streaming = new Map([[1, ['netflix' as const]], [2, ['hbomax' as const]], [3, []]])
  it('keeps films on a switched-on service and drops the rest and the unknown', () => {
    expect(streamableOnly([e(1), e(2), e(3), e(4)], streaming, ['netflix']).map((f) => f.movie.tmdbId)).toEqual([1])
  })
  it('keeps nothing with no services switched on', () => {
    expect(streamableOnly([e(1), e(2)], streaming, [])).toEqual([])
  })
})
