import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleScores, SCORES_CACHE } from './scores'

afterEach(() => { vi.restoreAllMocks() })

describe('handleScores', () => {
  it('returns every current answer', async () => {
    const result = await handleScores({ all: async () => ({ '11036': { critic: 51, audience: 78 } }) })
    expect(result).toEqual({ status: 200, body: { '11036': { critic: 51, audience: 78 } }, cacheControl: SCORES_CACHE })
  })

  it('lets only the browser cache it: the route is behind the household session, which a shared cache would skip', () => {
    expect(SCORES_CACHE).toMatch(/^private,/)
    expect(SCORES_CACHE).not.toMatch(/public|s-maxage/)
  })

  it('logs a failed read and answers 502 rather than an empty cache', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await handleScores({ all: async () => { throw new Error('db down') } })
    expect(result.status).toBe(502)
    expect(log).toHaveBeenCalledWith('score cache read failed', 'db down')
  })

  it('answers 503 without the Supabase env vars', async () => {
    expect((await handleScores(undefined)).status).toBe(503)
  })
})
