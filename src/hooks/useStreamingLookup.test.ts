import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useStreamingLookup } from './useStreamingLookup'
import { getWatchProviders } from '../api/tmdb'
import type { WatchlistEntry } from '../types'

vi.mock('../api/tmdb', () => ({ getWatchProviders: vi.fn() }))
const lookup = vi.mocked(getWatchProviders)
const e = (tmdbId: number) => ({ addedAt: '', profileId: 'b', movie: { tmdbId, title: String(tmdbId), year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } }) as WatchlistEntry

beforeEach(() => {
  lookup.mockReset()
  lookup.mockImplementation(async (id: number) => {
    if (id === 3) throw new Error('offline')
    return { streaming: id === 1 ? ['netflix'] : [], rent: [] }
  })
})

describe('useStreamingLookup', () => {
  it('stays null while closed and looks nothing up', () => {
    const { result } = renderHook(() => useStreamingLookup([e(1)], false))
    expect(result.current).toBeNull()
    expect(lookup).not.toHaveBeenCalled()
  })

  it('answers once every lookup settles, leaving failed lookups unknown', async () => {
    const { result } = renderHook(() => useStreamingLookup([e(1), e(2), e(3)], true))
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(result.current!.get(1)).toEqual(['netflix'])
    expect(result.current!.get(2)).toEqual([])
    expect(result.current!.has(3)).toBe(false)
  })

  it('keeps the previous answers up while a newly added film is looked up', async () => {
    const { result, rerender } = renderHook(({ list }) => useStreamingLookup(list, true), { initialProps: { list: [e(1)] } })
    await waitFor(() => expect(result.current?.get(1)).toEqual(['netflix']))
    rerender({ list: [e(1), e(2)] })
    expect(result.current?.get(1)).toEqual(['netflix'])
    await waitFor(() => expect(result.current?.has(2)).toBe(true))
  })
})
