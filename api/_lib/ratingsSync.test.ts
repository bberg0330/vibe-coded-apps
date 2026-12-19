// The nightly job is thin wiring: this checks the order, the time split and what
// is skipped when something isn't configured. The steps themselves are tested in
// api/_lib/{ratings,rewind,alerts}.test.ts.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const m = vi.hoisted(() => ({
  syncRatings: vi.fn(async (..._args: unknown[]) => ({ checked: 3 })),
  refreshRewind: vi.fn(async (..._args: unknown[]) => ({ years: 1 })),
  checkWatchlist: vi.fn(async (..._args: unknown[]) => ({ alerts: 0 })),
  cache: vi.fn(() => ({}) as unknown),
  backfill: vi.fn(() => ({ cursor: async () => ({ year: 2001, page: 2 }) }) as unknown),
  rewind: vi.fn(() => ({}) as unknown),
  alerts: vi.fn(() => ({}) as unknown),
  plex: vi.fn(() => ({}) as unknown),
  syncPlex: vi.fn(async (..._args: unknown[]) => ({ result: 'synced' })),
  rt: vi.fn(() => ({}) as unknown),
  syncRt: vi.fn(async (..._args: unknown[]) => ({ checked: 5 })),
  filmInfo: vi.fn((token: string) => `info:${token}`),
}))

vi.mock('@vercel/schedules', () => ({ handleSchedule: (fn: unknown) => fn }))
vi.mock('./ratings.js', () => ({ syncRatings: m.syncRatings, DEFAULT_SYNC_BUDGET: 111 }))
vi.mock('./rewind.js', () => ({ refreshRewind: m.refreshRewind }))
vi.mock('./alerts.js', () => ({ checkWatchlist: m.checkWatchlist }))
vi.mock('./plex.js', () => ({ syncPlex: m.syncPlex }))
vi.mock('./rottenTomatoes.js', () => ({ syncRottenTomatoes: m.syncRt, tmdbFilmInfo: m.filmInfo }))
vi.mock('./scoreCache.js', () => ({
  supabaseScoreCache: m.cache, supabaseBackfillStore: m.backfill, supabaseRewindStore: m.rewind, supabaseAlertStore: m.alerts, supabasePlexStore: m.plex, supabaseRtStore: m.rt,
}))

const { POST } = await import('../cron/ratings-sync') as unknown as { POST: (meta: { executionId: string }) => Promise<void> }
const NOW = new Date('2026-06-15T09:17:00.000Z').getTime()
const RUN = 240_000, SLICE = 30_000, PLEX = 45_000, RT = 60_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubEnv('TMDB_TOKEN', 'tmdb')
  vi.stubEnv('OMDB_KEY', 'omdb')
  vi.stubEnv('OMDB_SYNC_BUDGET', '')
  for (const fn of Object.values(m)) if ('mockClear' in fn) fn.mockClear()
  m.cache.mockReturnValue({})
  m.rewind.mockReturnValue({})
  m.alerts.mockReturnValue({})
  m.plex.mockReturnValue({})
  m.rt.mockReturnValue({})
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('ratings-sync schedule', () => {
  it('leaves 30s each for Rewind and the alert check, 60s for Rotten Tomatoes, then 45s for Plex at the end', async () => {
    await POST({ executionId: 'e1' })
    expect(m.syncRatings.mock.calls[0][2]).toMatchObject({ deadline: NOW + RUN - 2 * SLICE - RT - PLEX })
    expect(m.refreshRewind.mock.calls[0][2]).toMatchObject({ deadline: NOW + RUN - SLICE - RT - PLEX, cursor: { year: 2001, page: 2 } })
    expect(m.syncRt.mock.calls[0][1]).toMatchObject({ deadline: NOW + RUN - SLICE - PLEX, limit: 600 })
    expect(m.checkWatchlist.mock.calls[0][2]).toEqual({ deadline: NOW + RUN - PLEX })
    expect(m.syncPlex.mock.calls[0][2]).toEqual({ deadline: NOW + RUN })
  })

  it('logs a failed Plex sync without failing the run', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.syncPlex.mockRejectedValueOnce(new Error('plex down'))
    await expect(POST({ executionId: 'e1' })).resolves.toBeUndefined()
    expect(err).toHaveBeenCalledWith('plex: nightly sync failed', 'e1', expect.any(Error))
  })

  it('gives the Rotten Tomatoes step a TMDB title lookup for films that come without a title', async () => {
    await POST({ executionId: 'e1' })
    expect(m.filmInfo).toHaveBeenCalledWith('tmdb')
    expect(m.syncRt.mock.calls[0][1]).toMatchObject({ filmInfo: 'info:tmdb' })
  })

  it('uses RT_SYNC_LIMIT when set', async () => {
    vi.stubEnv('RT_SYNC_LIMIT', '25')
    await POST({ executionId: 'e1' })
    expect(m.syncRt.mock.calls[0][1]).toMatchObject({ limit: 25 })
  })

  it('logs a failed Rotten Tomatoes step without failing the run or skipping the rest', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.syncRt.mockRejectedValueOnce(new Error('rt down'))
    await expect(POST({ executionId: 'e1' })).resolves.toBeUndefined()
    expect(err).toHaveBeenCalledWith('rotten-tomatoes: nightly sync failed', 'e1', expect.any(Error))
    expect(m.checkWatchlist).toHaveBeenCalled()
    expect(m.syncPlex).toHaveBeenCalled()
  })

  it('skips Rotten Tomatoes when its store is not configured', async () => {
    m.rt.mockReturnValue(undefined)
    await POST({ executionId: 'e1' })
    expect(m.syncRt).not.toHaveBeenCalled()
  })

  it('skips Plex when its store is not configured', async () => {
    m.plex.mockReturnValue(undefined)
    await POST({ executionId: 'e1' })
    expect(m.syncPlex).not.toHaveBeenCalled()
  })

  it('uses OMDB_SYNC_BUDGET when set, else the default budget', async () => {
    await POST({ executionId: 'e1' })
    expect(m.syncRatings.mock.calls[0][2]).toMatchObject({ budget: 111 })
    vi.stubEnv('OMDB_SYNC_BUDGET', '40')
    await POST({ executionId: 'e2' })
    expect(m.syncRatings.mock.calls[1][2]).toMatchObject({ budget: 40 })
  })

  it('fails loudly, doing nothing, when the score cache is not configured', async () => {
    m.cache.mockReturnValue(undefined)
    await expect(POST({ executionId: 'e1' })).rejects.toThrow(/score cache not configured/)
    expect(m.syncRatings).not.toHaveBeenCalled()
  })

  it('skips Rewind and alerts without a TMDB token, but still rates', async () => {
    vi.stubEnv('TMDB_TOKEN', '')
    await POST({ executionId: 'e1' })
    expect(m.syncRatings).toHaveBeenCalledOnce()
    expect(m.refreshRewind).not.toHaveBeenCalled()
    expect(m.checkWatchlist).not.toHaveBeenCalled()
  })

  it('skips Rewind (but not the alert check) when its store is not configured', async () => {
    m.rewind.mockReturnValue(undefined)
    await POST({ executionId: 'e1' })
    expect(m.refreshRewind).not.toHaveBeenCalled()
    expect(m.checkWatchlist).toHaveBeenCalledOnce()
  })
})
