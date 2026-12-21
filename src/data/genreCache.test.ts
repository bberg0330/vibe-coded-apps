import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cachedGenres, rememberGenres, resetGenreCache } from './genreCache'

beforeEach(() => { localStorage.clear(); resetGenreCache() })

describe('genre cache', () => {
  it('looks up films not yet known, once each, and remembers them across reloads', async () => {
    const lookup = vi.fn(async (id: number) => [id === 1 ? 'Drama' : 'Comedy'])
    await rememberGenres([1, 2, 2], lookup)
    expect(lookup).toHaveBeenCalledTimes(2)
    expect(cachedGenres(1)).toEqual(['Drama'])
    resetGenreCache() // a new page load reads localStorage
    expect(cachedGenres(2)).toEqual(['Comedy'])
    await rememberGenres([1, 2], lookup)
    expect(lookup).toHaveBeenCalledTimes(2)
  })

  it('skips a failed lookup and asks again next time', async () => {
    const lookup = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(['Drama'])
    await rememberGenres([1], lookup)
    expect(cachedGenres(1)).toBeUndefined()
    await rememberGenres([1], lookup)
    expect(cachedGenres(1)).toEqual(['Drama'])
  })

  it('ignores stored data that is not a map of string lists', () => {
    localStorage.setItem('mn.genres', JSON.stringify({ 1: ['Drama'], 2: [5], 3: 'Comedy' }))
    expect(cachedGenres(1)).toEqual(['Drama'])
    expect(cachedGenres(2)).toBeUndefined()
    expect(cachedGenres(3)).toBeUndefined()
  })

  it('survives unreadable storage', () => {
    localStorage.setItem('mn.genres', '{not json')
    expect(cachedGenres(1)).toBeUndefined()
  })
})
