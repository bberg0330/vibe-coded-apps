import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ensureRtScores, parseRtAnswers, resetRtRequestsForTests, RT_TRIES } from './rt'
import { getRtScores, hasRtAnswer, loadScores, resetScoresForTests, type RtScoreData } from '../data/scores'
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

  it('waits for the startup load before asking, then skips the films it answered', async () => {
    let finish!: () => void
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise<Response>((resolve) => {
      finish = () => resolve({ ok: true, status: 200, json: async () => ({ '1': { rt: null } }) } as Response)
    })))
    const loading = loadScores()
    const asked = ensureRtScores(1)
    await Promise.resolve()
    const f = stub({})
    expect(f).not.toHaveBeenCalled()

    finish()
    await loading
    await asked
    expect(f).not.toHaveBeenCalled()
    expect(hasRtAnswer(1)).toBe(true)
  })

  it('asks nothing for a film the startup load already answered', async () => {
    resetScoresForTests({ '1': { rt: null } })
    const f = stub({})
    await ensureRtScores(1)
    expect(f).not.toHaveBeenCalled()
  })

  it('asks again about films the server left out, a few times a session at most', async () => {
    vi.useFakeTimers()
    try {
      const f = stub({})
      const done = ensureRtScores(3)
      await vi.runAllTimersAsync()
      await done
      expect(f).toHaveBeenCalledTimes(RT_TRIES)
      expect(hasRtAnswer(3)).toBe(false)
      await ensureRtScores(3)
      expect(f).toHaveBeenCalledTimes(RT_TRIES)
    } finally {
      vi.useRealTimers()
    }
  })

  it('fills in a film the server reaches on a later request', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => (++calls === 1 ? {} : { 5: rt(70, 60) }) })))
      const done = ensureRtScores(5)
      await vi.runAllTimersAsync()
      await done
      expect(getRtScores(5)).toEqual(rt(70, 60))
    } finally {
      vi.useRealTimers()
    }
  })

  it('settles without an answer when the requests fail', async () => {
    vi.useFakeTimers()
    try {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
      const done = ensureRtScores(4)
      await vi.runAllTimersAsync()
      await expect(done).resolves.toBeUndefined()
      expect(hasRtAnswer(4)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('parseRtAnswers', () => {
  it('keeps well-formed answers and drops the rest, treating a bad body as no answers', () => {
    expect(parseRtAnswers({ 1: rt(90, 80), 2: null, 3: { tomatometer: 'lots' }, 4: 7 })).toEqual({ 1: rt(90, 80), 2: null })
    expect(parseRtAnswers(null)).toEqual({})
    expect(parseRtAnswers([rt(1, 2)])).toEqual({})
    expect(parseRtAnswers('oops')).toEqual({})
  })
})
