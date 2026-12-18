import { describe, it, expect, vi, afterEach } from 'vitest'
import { getPlex, parseStatus } from './plex'

afterEach(() => vi.unstubAllGlobals())

describe('plex client', () => {
  it('reads a malformed status as unavailable', () => {
    expect(parseStatus(null).state).toBe('unavailable')
    expect(parseStatus({ state: 'weird' }).state).toBe('unavailable')
  })

  it('keeps only app.plex.tv links', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({
      status: { state: 'connected', libraries: 1, checkedAt: null },
      films: { 1: { url: 'https://app.plex.tv/desktop/#!/x', stale: false }, 2: { url: 'javascript:alert(1)' }, 3: 'nope' },
    }) })))
    const { films } = await getPlex([1, 2, 3])
    expect([...films.keys()]).toEqual([1])
  })
})
