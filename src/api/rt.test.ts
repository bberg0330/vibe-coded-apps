import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ensureRtScores, resetRtRequestsForTests } from './rt'
import { getRtScores, hasRtAnswer, resetScoresForTests, type RtScoreData } from '../data/scores'
import { rt } from '../data/rtScores.testutil'

/** Stubs `/api/rt?ids=`: each film in `known` is answered (scores or null); the rest are left out. */
function stub(known: Record<number, RtScoreData | null>) {
  const f = vi.fn().mockImplementation(async (url: string) => {
    const ids = new URL(url, 'http://localhost').searchParams.get('ids')!.split(',')
    const body: Record<string, RtScoreData | null> = {}
    for (const id of ids) if (Number(id) in known) body[id] = known[Number(id)]
    return { ok: true, status: 200, json: async () => body }
  })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => {
  resetScoresForTests()
  resetRtRequestsForTests()
})
afterEach(() => vi.unstubAllGlobals())

describe('ensureRtScores', () => {
  it('batches films asked for in the same moment into one request and remembers the answers', async () => {
    const f = stub({ 1: rt(90, 80), 2: null })
    await Promise.all([ensureRtScores(1), ensureRtScores(2)])
    expect(f).toHaveBeenCalledTimes(1)
    expect(new URL(f.mock.calls[0][0], 'http://localhost').searchParams.get('ids')).toBe('1,2')
    expect(getRtScores(1)).toEqual(rt(90, 80))
    expect(hasRtAnswer(2)).toBe(true)
  })

  it('asks nothing for a film the startup load already answered', async () => {
    resetScoresForTests({ '1': { rt: null } })
    const f = stub({})
    await ensureRtScores(1)
    expect(f).not.toHaveBeenCalled()
  })

  it('asks about a film once a session, even when the server had no answer yet', async () => {
    const f = stub({})
    await ensureRtScores(3)
    await ensureRtScores(3)
    expect(f).toHaveBeenCalledTimes(1)
    expect(hasRtAnswer(3)).toBe(false)
  })

  it('settles without an answer when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(ensureRtScores(4)).resolves.toBeUndefined()
    expect(hasRtAnswer(4)).toBe(false)
  })
})
