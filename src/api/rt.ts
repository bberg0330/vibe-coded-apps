import { hasRtAnswer, rememberRt, type RtScoreData } from '../data/scores'
import { apiFetch } from '../data/session'

/** Matches MAX_SCORE_BATCH in api/_lib/lookups.ts. */
const BATCH_SIZE = 25

/** Films asked about this session, answered or not: each is asked once, so a film with no answer yet doesn't keep the server busy. */
const asked = new Map<number, Promise<void>>()
let queued = new Map<number, () => void>()
let scheduled = false

export function resetRtRequestsForTests(): void {
  asked.clear()
  queued = new Map()
  scheduled = false
}

/**
 * Makes sure this session has asked the server for a film's Rotten Tomatoes scores,
 * batched with any other films asked for in the same moment. Resolves once the answer
 * (if any) is in the score cache. Films the startup load already answered cost nothing.
 */
export function ensureRtScores(tmdbId: number): Promise<void> {
  if (hasRtAnswer(tmdbId)) return Promise.resolve()
  const pending = asked.get(tmdbId)
  if (pending) return pending
  const promise = new Promise<void>((resolve) => {
    queued.set(tmdbId, resolve)
    // A screen mounts its cards in one render pass, so gathering until the end of the task is enough to batch them.
    if (!scheduled) {
      scheduled = true
      queueMicrotask(flush)
    }
  })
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
        // Left out means no answer yet: leave it unasked-for in the cache and try again next session.
        if (key in answers) rememberRt(id, answers[key])
        batch.get(id)?.()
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
