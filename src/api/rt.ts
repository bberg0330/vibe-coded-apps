import { hasRtAnswer, rememberRt, whenScoresLoaded, type RtScoreData } from '../data/scores'
import { apiFetch } from '../data/session'

/** Matches MAX_SCORE_BATCH in api/_lib/lookups.ts. */
const BATCH_SIZE = 25

/** Requests one film may take a session. The server looks up a few new films per request, so a screen of new films fills in over two or three. */
export const RT_TRIES = 4
/** Wait before asking again about films the server left out. */
export const RT_RETRY_MS = 2_000

/** Films asked about this session, answered or not, so no film is asked about more than RT_TRIES times. */
const asked = new Map<number, Promise<void>>()
const tries = new Map<number, number>()
let queued = new Map<number, () => void>()
let scheduled = false

export function resetRtRequestsForTests(): void {
  asked.clear()
  tries.clear()
  queued = new Map()
  scheduled = false
}

function enqueue(tmdbId: number, resolve: () => void): void {
  queued.set(tmdbId, resolve)
  // A screen mounts its cards in one render pass, so gathering until the end of the task is enough to batch them.
  if (!scheduled) {
    scheduled = true
    queueMicrotask(flush)
  }
}

/**
 * Makes sure this session has asked the server for a film's Rotten Tomatoes scores,
 * batched with any other films asked for in the same moment. Resolves once the answer
 * is in the score cache, or after RT_TRIES requests that left the film out. Films the startup load already answered cost nothing.
 */
export function ensureRtScores(tmdbId: number): Promise<void> {
  if (hasRtAnswer(tmdbId)) return Promise.resolve()
  const pending = asked.get(tmdbId)
  if (pending) return pending
  // Wait out the startup load: a film it is about to answer must not be asked about.
  const promise = whenScoresLoaded().then(() => (hasRtAnswer(tmdbId) ? undefined : new Promise<void>((resolve) => enqueue(tmdbId, resolve))))
  asked.set(tmdbId, promise)
  return promise
}

function flush(): void {
  const batch = queued
  queued = new Map()
  scheduled = false
  const ids = [...batch.keys()]
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE)
    void fetchChunk(chunk).then((answers) => {
      for (const id of chunk) {
        const key = String(id)
        const resolve = batch.get(id)!
        if (key in answers) {
          rememberRt(id, answers[key])
          resolve()
          continue
        }
        // Left out means no answer yet (the server's per-request cap, say): ask again shortly, a few times at most.
        const n = (tries.get(id) ?? 0) + 1
        tries.set(id, n)
        if (n < RT_TRIES) setTimeout(() => enqueue(id, resolve), RT_RETRY_MS)
        else resolve()
      }
    })
  }
}

async function fetchChunk(ids: number[]): Promise<Record<string, RtScoreData | null>> {
  try {
    const res = await apiFetch(`/api/rt?ids=${ids.join(',')}`)
    if (!res.ok) return {}
    return parseRtAnswers(await res.json())
  } catch {
    return {}
  }
}

const isPercent = (v: unknown) => v === null || (typeof v === 'number' && v >= 0 && v <= 100)
const isCall = (v: unknown) => v === null || v === 'POSITIVE' || v === 'NEGATIVE'

/** The answers in an /api/rt body that have the right shape; anything else counts as no answer. */
export function parseRtAnswers(body: unknown): Record<string, RtScoreData | null> {
  const out: Record<string, RtScoreData | null> = {}
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return out
  for (const [id, v] of Object.entries(body)) {
    if (v === null) { out[id] = null; continue }
    if (typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    if (!isPercent(r.tomatometer) || !isPercent(r.popcornmeter) || !isCall(r.criticsSentiment) || !isCall(r.audienceSentiment)) continue
    out[id] = {
      tomatometer: r.tomatometer as number | null, popcornmeter: r.popcornmeter as number | null,
      criticsSentiment: r.criticsSentiment as RtScoreData['criticsSentiment'], audienceSentiment: r.audienceSentiment as RtScoreData['audienceSentiment'],
      certifiedFresh: r.certifiedFresh === true, verifiedHot: r.verifiedHot === true,
    }
  }
  return out
}
