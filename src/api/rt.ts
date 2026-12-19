import { hasRtAnswer, rememberRt, type RtScoreData } from '../data/scores'
import { apiFetch } from '../data/session'

/** Matches MAX_SCORE_BATCH in api/_lib/lookups.ts. */
const BATCH_SIZE = 25

/** Requests one film may take a session. The server looks up a few new films per request, so a screen of new films fills in over two or three. */
export const RT_TRIES = 3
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
  const promise = new Promise<void>((resolve) => enqueue(tmdbId, resolve))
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
    return ((await res.json()) as Record<string, RtScoreData | null>) ?? {}
  } catch {
    return {}
  }
}
