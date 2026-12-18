import { describe, it, expect, vi } from 'vitest'
import { handlePlex, openToken, plexFilmUrl, sealToken, syncPlex, PURGE_AFTER_MS, type PlexAccount, type PlexFilmRow, type PlexStore } from './plex'

const KEY = Buffer.alloc(32, 7).toString('base64')
const NOW = new Date('2026-12-18T09:00:00Z')
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response

/** In-memory PlexStore. */
function memoryStore(account: PlexAccount | null, rows: (PlexFilmRow & { seenAt: string })[] = []) {
  const state = { account, rows }
  const store: PlexStore = {
    account: vi.fn(async () => state.account && { ...state.account }),
    connect: vi.fn(async (tokenEnc) => { state.account = { tokenEnc, state: 'connected', servers: [], checkedAt: null, updatedAt: NOW.toISOString() } }),
    setState: vi.fn(async (s, from) => { if (state.account && from.includes(state.account.state)) state.account = { ...state.account, state: s, updatedAt: NOW.toISOString() } }),
    saveSync: vi.fn(async (servers, at) => { state.account = { ...state.account!, servers, checkedAt: at.toISOString() } }),
    upsertFilms: vi.fn(async (list, seenAt) => {
      // Like Postgres: one upsert can't touch the same (tmdb_id, server_id) twice.
      const keys = list.map((r: PlexFilmRow) => `${r.tmdbId}:${r.serverId}`)
      if (new Set(keys).size !== keys.length) throw new Error('ON CONFLICT DO UPDATE command cannot affect row a second time')
      for (const r of list) {
        state.rows = state.rows.filter((x) => !(x.tmdbId === r.tmdbId && x.serverId === r.serverId))
        state.rows.push({ ...r, seenAt: seenAt.toISOString() })
      }
    }),
    dropUnseen: vi.fn(async (serverId, before) => { state.rows = state.rows.filter((r) => r.serverId !== serverId || r.seenAt >= before.toISOString()) }),
    dropServersExcept: vi.fn(async (ids) => { state.rows = state.rows.filter((r) => ids.includes(r.serverId)) }),
    films: vi.fn(async (ids) => state.rows.filter((r) => ids.includes(r.tmdbId))),
    purge: vi.fn(async () => { state.rows = []; state.account = { ...state.account!, tokenEnc: null, servers: [], checkedAt: null } }),
  }
  return { store, state }
}

const connected = (servers: PlexAccount['servers'] = []): PlexAccount =>
  ({ tokenEnc: sealToken('user-token', KEY), state: 'connected', servers, checkedAt: null, updatedAt: NOW.toISOString() })

/** A fake plex.tv + servers. `down` servers never answer. */
function fakePlex(opts: { libraries?: Record<string, { tmdbId: number; ratingKey: string }[]>; down?: string[]; unauthorized?: boolean } = {}) {
  const libs = opts.libraries ?? {}
  return vi.fn(async (url: string) => {
    if (url.includes('/resources')) {
      if (opts.unauthorized) return json({}, 401)
      return json(Object.keys(libs).map((id) => ({
        name: `Server ${id}`, clientIdentifier: id, provides: 'server', accessToken: `tok-${id}`,
        connections: [{ uri: `https://local-${id}`, local: true }, { uri: `https://${id}.plex.direct`, local: false }],
      })))
    }
    const host = new URL(url).host
    const id = host.replace('.plex.direct', '').replace('local-', '')
    if (host.startsWith('local-') || opts.down?.includes(id)) throw new Error('timeout')
    if (url.endsWith('/library/sections')) return json({ MediaContainer: { Directory: [{ key: '1', type: 'movie' }, { key: '2', type: 'show' }] } })
    if (url.includes('/library/sections/1/all')) {
      const q = new URL(url).searchParams
      const start = Number(q.get('X-Plex-Container-Start') ?? 0)
      const page = libs[id].slice(start, start + Number(q.get('X-Plex-Container-Size') ?? libs[id].length))
      return json({ MediaContainer: { totalSize: libs[id].length, Metadata: page.map((f) => ({ ratingKey: f.ratingKey, Guid: [{ id: 'imdb://tt1' }, { id: `tmdb://${f.tmdbId}` }] })) } })
    }
    throw new Error(`unexpected ${url}`)
  }) as unknown as typeof fetch
}

describe('token sealing', () => {
  it('round-trips and never stores the raw token', () => {
    const sealed = sealToken('secret-token', KEY)
    expect(sealed).not.toContain('secret-token')
    expect(openToken(sealed, KEY)).toBe('secret-token')
  })
})

describe('syncPlex', () => {
  it('copies every shared server’s movie libraries, matched by TMDB id', async () => {
    const { store, state } = memoryStore(connected())
    const fetch = fakePlex({ libraries: { friend: [{ tmdbId: 603, ratingKey: '11' }], mine: [{ tmdbId: 680, ratingKey: '22' }] } })

    const summary = await syncPlex(store, { key: KEY, fetch, now: () => NOW })

    expect(summary).toEqual({ result: 'synced', servers: 2, films: 2, unreachable: [] })
    expect(state.rows.map((r) => [r.tmdbId, r.serverId])).toEqual([[603, 'friend'], [680, 'mine']])
    expect(state.account?.servers).toEqual([
      { id: 'friend', name: 'Server friend', reachable: true, libraries: 1 },
      { id: 'mine', name: 'Server mine', reachable: true, libraries: 1 },
    ])
  })

  it('copies a film once when the library holds two copies of it (e.g. two editions)', async () => {
    const { store, state } = memoryStore(connected())
    const fetch = fakePlex({ libraries: { friend: [{ tmdbId: 603, ratingKey: '11' }, { tmdbId: 603, ratingKey: '12' }, { tmdbId: 680, ratingKey: '22' }] } })

    const summary = await syncPlex(store, { key: KEY, fetch, now: () => NOW })

    expect(summary).toMatchObject({ result: 'synced', films: 2, unreachable: [] })
    expect(state.rows.map((r) => [r.tmdbId, r.ratingKey])).toEqual([[603, '11'], [680, '22']])
  })

  it('copies a film once when its two copies fall on different pages', async () => {
    const { store, state } = memoryStore(connected())
    const first = Array.from({ length: 500 }, (_, i) => ({ tmdbId: i + 1, ratingKey: `k${i + 1}` }))
    const fetch = fakePlex({ libraries: { friend: [...first, { tmdbId: 1, ratingKey: 'copy' }] } })

    const summary = await syncPlex(store, { key: KEY, fetch, now: () => NOW })

    expect(summary).toMatchObject({ result: 'synced', films: 500, unreachable: [] })
    expect(state.rows.find((r) => r.tmdbId === 1)?.ratingKey).toBe('k1')
  })

  it('keeps an unreachable server’s films and marks it unreachable', async () => {
    const { store, state } = memoryStore(connected([{ id: 'friend', name: 'Server friend', reachable: true, libraries: 1 }]),
      [{ tmdbId: 603, serverId: 'friend', ratingKey: '11', seenAt: '2026-12-17T09:00:00Z' }])

    await syncPlex(store, { key: KEY, fetch: fakePlex({ libraries: { friend: [] }, down: ['friend'] }), now: () => NOW })

    expect(state.rows).toHaveLength(1)
    expect(state.account?.servers[0]).toMatchObject({ reachable: false, libraries: 1 })
  })

  it('drops films that left a library and servers no longer shared', async () => {
    const { store, state } = memoryStore(connected(), [
      { tmdbId: 1, serverId: 'friend', ratingKey: 'old', seenAt: '2026-12-17T09:00:00Z' },
      { tmdbId: 2, serverId: 'gone', ratingKey: 'x', seenAt: '2026-12-17T09:00:00Z' },
    ])

    await syncPlex(store, { key: KEY, fetch: fakePlex({ libraries: { friend: [{ tmdbId: 3, ratingKey: '33' }] } }), now: () => NOW })

    expect(state.rows.map((r) => r.tmdbId)).toEqual([3])
  })

  it('deletes nothing when plex.tv answers with something that is not a list', async () => {
    const { store, state } = memoryStore(connected(), [{ tmdbId: 1, serverId: 'a', ratingKey: '1', seenAt: '' }])
    const fetch = vi.fn(async () => json({ error: 'maintenance' })) as unknown as typeof globalThis.fetch
    await expect(syncPlex(store, { key: KEY, fetch, now: () => NOW })).rejects.toThrow(/not a list/)
    expect(state.rows).toHaveLength(1)
  })

  it('asks for a new sign-in when the saved token cannot be opened (key changed)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { store, state } = memoryStore({ ...connected(), tokenEnc: sealToken('t', Buffer.alloc(32, 9).toString('base64')) })
    expect(await syncPlex(store, { key: KEY, fetch: fakePlex(), now: () => NOW })).toEqual({ result: 'expired' })
    expect(state.account?.state).toBe('expired')
    err.mockRestore()
  })

  it('marks the connection expired when Plex rejects the sign-in', async () => {
    const { store, state } = memoryStore(connected())
    expect(await syncPlex(store, { key: KEY, fetch: fakePlex({ unauthorized: true }), now: () => NOW })).toEqual({ result: 'expired' })
    expect(state.account?.state).toBe('expired')
  })

  it('purges the token and films only once a disconnect is past its undo window', async () => {
    const recent = { ...connected(), state: 'disconnected' as const, updatedAt: new Date(NOW.getTime() - 60_000).toISOString() }
    const { store } = memoryStore(recent)
    expect(await syncPlex(store, { key: KEY, fetch: fakePlex(), now: () => NOW })).toEqual({ result: 'skipped' })

    const old = { ...recent, updatedAt: new Date(NOW.getTime() - PURGE_AFTER_MS - 1).toISOString() }
    const later = memoryStore(old, [{ tmdbId: 1, serverId: 'a', ratingKey: '1', seenAt: '' }])
    expect(await syncPlex(later.store, { key: KEY, fetch: fakePlex(), now: () => NOW })).toEqual({ result: 'purged' })
    expect(later.state.rows).toEqual([])
    expect(later.state.account?.tokenEnc).toBeNull()
  })
})

describe('handlePlex', () => {
  const deps = (fetch = fakePlex()) => ({ key: KEY, fetch, now: () => NOW })

  it('reports unavailable without Supabase or a key', async () => {
    expect(await handlePlex('GET', {}, null, undefined, { key: KEY })).toEqual({
      status: 200, body: { status: { state: 'unavailable', libraries: 0, checkedAt: null }, films: {} },
    })
    expect((await handlePlex('POST', {}, { action: 'start' }, memoryStore(null).store, { key: undefined })).status).toBe(503)
  })

  it('returns links for asked-about films, stale when their server was unreachable', async () => {
    const { store } = memoryStore(
      { ...connected([{ id: 'a', name: 'A', reachable: true, libraries: 2 }, { id: 'b', name: 'B', reachable: false, libraries: 1 }]), checkedAt: '2026-12-18T08:02:00Z' },
      [{ tmdbId: 1, serverId: 'a', ratingKey: '11', seenAt: '' }, { tmdbId: 2, serverId: 'b', ratingKey: '22', seenAt: '' }],
    )

    const res = await handlePlex('GET', { ids: '1,2,3,x' }, null, store, deps())

    expect(res.body).toEqual({
      status: { state: 'connected', libraries: 3, checkedAt: '2026-12-18T08:02:00Z' },
      films: { 1: { url: plexFilmUrl('a', '11'), stale: false }, 2: { url: plexFilmUrl('b', '22'), stale: true } },
    })
  })

  it('shows nothing once disconnected', async () => {
    const { store } = memoryStore({ ...connected(), state: 'disconnected' }, [{ tmdbId: 1, serverId: 'a', ratingKey: '1', seenAt: '' }])
    expect((await handlePlex('GET', { ids: '1' }, null, store, deps())).body).toEqual({
      status: { state: 'disconnected', libraries: 0, checkedAt: null }, films: {},
    })
  })

  it('starts a PIN sign-in and finishes it once approved, saving the token sealed', async () => {
    const { store, state } = memoryStore(null)
    let approved = false
    const fetch = vi.fn(async (url: string) => {
      if (url.includes('/pins?')) return json({ id: 42, code: 'abcd' })
      if (url.endsWith('/pins/42')) return json({ id: 42, authToken: approved ? 'user-token' : null })
      if (url.includes('/resources')) return json([])
      throw new Error(url)
    }) as unknown as typeof globalThis.fetch

    const start = await handlePlex('POST', {}, { action: 'start' }, store, deps(fetch))
    expect(start.body).toMatchObject({ pinId: 42 })
    expect((start.body as { authUrl: string }).authUrl).toMatch(/^https:\/\/app\.plex\.tv\/auth#\?clientID=.+code=abcd/)

    expect((await handlePlex('POST', {}, { action: 'finish', pinId: 42 }, store, deps(fetch))).body).toEqual({ pending: true })
    approved = true
    const done = await handlePlex('POST', {}, { action: 'finish', pinId: 42 }, store, deps(fetch))
    expect(done.body).toMatchObject({ status: { state: 'connected' } })
    expect(state.account?.tokenEnc).not.toContain('user-token')
    expect(openToken(state.account!.tokenEnc!, KEY)).toBe('user-token')
  })

  it('finishes a disconnect on the next GET once the undo window has passed', async () => {
    const old = { ...connected(), state: 'disconnected' as const, updatedAt: new Date(NOW.getTime() - PURGE_AFTER_MS - 1).toISOString() }
    const { store, state } = memoryStore(old, [{ tmdbId: 1, serverId: 'a', ratingKey: '1', seenAt: '' }])
    await handlePlex('GET', { ids: '1' }, null, store, deps())
    expect(state.account?.tokenEnc).toBeNull()
    expect(state.rows).toEqual([])
  })

  it('disconnects, and Undo puts it back', async () => {
    const { store, state } = memoryStore(connected())
    await handlePlex('POST', {}, { action: 'disconnect' }, store, deps())
    expect(state.account?.state).toBe('disconnected')
    await handlePlex('POST', {}, { action: 'undoDisconnect' }, store, deps())
    expect(state.account?.state).toBe('connected')
  })

  it('refresh re-syncs only when the last check is old', async () => {
    const fresh = memoryStore({ ...connected(), checkedAt: new Date(NOW.getTime() - 60_000).toISOString() })
    const fetch = fakePlex()
    await handlePlex('POST', {}, { action: 'refresh' }, fresh.store, deps(fetch))
    expect(fetch).not.toHaveBeenCalled()

    const stale = memoryStore({ ...connected(), checkedAt: '2026-12-17T09:00:00Z' })
    await handlePlex('POST', {}, { action: 'refresh' }, stale.store, deps(fetch))
    expect(fetch).toHaveBeenCalled()
  })

  it('answers 502 and logs when Plex fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetch = vi.fn(async () => json({}, 500)) as unknown as typeof globalThis.fetch
    expect((await handlePlex('POST', {}, { action: 'start' }, memoryStore(null).store, deps(fetch))).status).toBe(502)
    expect(err).toHaveBeenCalled()
    err.mockRestore()
  })
})
