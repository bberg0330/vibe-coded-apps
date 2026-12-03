import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleScores } from './scores'

afterEach(() => { vi.restoreAllMocks() })

describe('handleScores', () => {
  it('returns every current answer', async () => {
    const result = await handleScores({ all: async () => ({ '11036': { critic: 51, audience: 78 } }) })
    expect(result).toEqual({ status: 200, body: { '11036': { critic: 51, audience: 78 } } })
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
