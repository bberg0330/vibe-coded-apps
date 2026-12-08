// Two store ops whose read-apply-write cycles interleave must both land.
// The fake Supabase client below keeps one real row in memory and honours
// `.eq()` filters on update, with the revision bump the migration's trigger
// does, so a stale write matches 0 rows exactly as Postgres would.
import { describe, it, expect, vi } from 'vitest'
import type { StoreOp } from '../../src/types'

process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key'
process.env.SESSION_SECRET = 'test-session-secret'

type Row = Record<string, unknown>
let row: Row
/** Resolved in order; a read awaits its gate so a test can interleave ops. */
let readGates: Promise<void>[] = []
/** Runs after every read: lets a test simulate a writer landing in between. */
let afterRead: () => void = () => {}

function from() {
  let patch: Row | null = null
  const filters: [string, unknown][] = []
  const b: Record<string, unknown> = {}
  const chain = () => b
  Object.assign(b, { select: chain, order: chain, limit: chain, single: chain, maybeSingle: chain })
  b.eq = (col: string, val: unknown) => { filters.push([col, val]); return b }
  b.update = (p: Row) => { patch = p; return b }
  b.then = async (resolve: (v: unknown) => void) => {
    if (!patch) {
      const snapshot = structuredClone(row)
      await (readGates.shift() ?? Promise.resolve())
      afterRead()
      return resolve({ data: snapshot, error: null })
    }
    if (!filters.every(([c, v]) => row[c] === v)) return resolve({ data: null, error: null })
    row = { ...row, ...patch, revision: (row.revision as number) + 1 }
    resolve({ data: structuredClone(row), error: null })
  }
  return b
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from }) }))

const { default: handler } = await import('../store')
const { issueToken } = await import('./session')
const AUTH = { authorization: `Bearer ${issueToken('test-session-secret')}` }

function res() {
  const r = { statusCode: 0, body: undefined as unknown, setHeader() {},
    status(c: number) { r.statusCode = c; return r }, json(b: unknown) { r.body = b; return r } }
  return r
}

const watch = (tmdbId: number) => ({
  watchedAt: `2026-01-0${tmdbId}T00:00:00.000Z`,
  movie: { tmdbId, title: `Film ${tmdbId}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
  discoveredVia: null,
})

describe('POST: concurrent ops', () => {
  it('keeps both writes when two ops read the same revision', async () => {
    row = { id: 1, revision: 0, version: 2, history: [], enabled_services: ['netflix'], now_watching: [], watchlist: [] }
    // Both first reads wait until both have started, so both see revision 0.
    let release!: () => void
    const bothRead = new Promise<void>((r) => { release = r })
    readGates = [bothRead, bothRead]

    const a = res(), b = res()
    const pa = handler({ method: 'POST', headers: AUTH, body: { type: 'logWatch', entry: watch(1) } as StoreOp } as never, a as never)
    const pb = handler({ method: 'POST', headers: AUTH, body: { type: 'logWatch', entry: watch(2) } as StoreOp } as never, b as never)
    release()
    await Promise.all([pa, pb])

    expect([a.statusCode, b.statusCode]).toEqual([200, 200])
    expect((row.history as { movie: { tmdbId: number } }[]).map((e) => e.movie.tmdbId).sort()).toEqual([1, 2])
    expect(row.revision).toBe(2)
  })

  it('gives up with 409 if every attempt loses the race, writing nothing', async () => {
    row = { id: 1, revision: 0, version: 2, history: [], enabled_services: ['netflix'], now_watching: [], watchlist: [] }
    readGates = []
    let reads = 0
    // Another writer lands between every read and its write.
    afterRead = () => { reads++; row = { ...row, revision: (row.revision as number) + 1 } }
    const r = res()
    await handler({ method: 'POST', headers: AUTH, body: { type: 'logWatch', entry: watch(3) } as StoreOp } as never, r as never)
    afterRead = () => {}
    expect(r.statusCode).toBe(409)
    expect(reads).toBe(5)
    expect(row.history).toEqual([])
  })
})
