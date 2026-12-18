import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const getPlex = vi.fn()
vi.mock('../api/plex', () => ({ getPlex: (ids: number[]) => getPlex(ids) }))
import { clearPlexCache, usePlexIds } from './usePlexFilms'

const film = (id: number) => ({ url: `https://app.plex.tv/desktop/#!/server/a/details?key=${id}`, stale: false })
const answer = (ids: number[], onPlex: number[]) =>
  ({ status: { state: 'connected', libraries: 1, checkedAt: null }, films: new Map(ids.filter((i) => onPlex.includes(i)).map((i) => [i, film(i)])) })

beforeEach(() => { clearPlexCache(); getPlex.mockReset() })

describe('usePlexIds', () => {
  it('finds which films are on Plex', async () => {
    getPlex.mockImplementation(async (ids: number[]) => answer(ids, [2]))
    const { result } = renderHook(() => usePlexIds([1, 2]))
    await waitFor(() => expect(result.current.get(2)).toEqual(film(2)))
    expect(result.current.has(1)).toBe(false)
  })

  it('reuses answers and asks only for films it has not seen', async () => {
    getPlex.mockImplementation(async (ids: number[]) => answer(ids, [1, 3]))
    const first = renderHook(() => usePlexIds([1, 2]))
    await waitFor(() => expect(first.result.current.has(1)).toBe(true))
    const second = renderHook(() => usePlexIds([1, 2, 3]))
    await waitFor(() => expect(second.result.current.has(3)).toBe(true))
    expect(second.result.current.has(1)).toBe(true)
    expect(getPlex.mock.calls).toEqual([[[1, 2]], [[3]]])
  })

  it('asks again once the cache is cleared (sign-in, disconnect)', async () => {
    getPlex.mockImplementation(async (ids: number[]) => ({ ...answer(ids, []), status: { state: 'disconnected', libraries: 0, checkedAt: null } }))
    const first = renderHook(() => usePlexIds([1]))
    await waitFor(() => expect(getPlex).toHaveBeenCalledTimes(1))
    first.unmount()
    clearPlexCache()
    getPlex.mockImplementation(async (ids: number[]) => answer(ids, [1]))
    const second = renderHook(() => usePlexIds([1]))
    await waitFor(() => expect(second.result.current.has(1)).toBe(true))
    expect(getPlex).toHaveBeenCalledTimes(2)
  })

  it('shows no badges when the lookup fails', async () => {
    getPlex.mockRejectedValue(new Error('down'))
    const { result } = renderHook(() => usePlexIds([1]))
    await waitFor(() => expect(getPlex).toHaveBeenCalled())
    expect(result.current.size).toBe(0)
  })

  it('asks for nothing when there are no films', () => {
    renderHook(() => usePlexIds([]))
    expect(getPlex).not.toHaveBeenCalled()
  })
})
