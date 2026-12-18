// Plex as a household service: sign in with Plex's own PIN flow, keep the
// token sealed in Supabase, and copy which films are in the Plex libraries
// shared with the account once a day (and when Settings opens). The browser
// only ever sees the connection state and per-film links.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { PlexFilm, PlexState, PlexStatus } from '../../src/types'

type Result = { status: number; body: unknown }

const PLEX_TV = 'https://plex.tv/api/v2'
/** Identifies Movie Night to Plex. Not a secret: it shows in the user's Plex device list. */
export const PLEX_CLIENT_ID = 'movie-night-household-app'
const PRODUCT = 'Movie Night'
/** Each Plex server request gives up after this long; a friend's server may be asleep. */
const SERVER_TIMEOUT_MS = 8_000
const PAGE_SIZE = 500
/** Opening Settings re-syncs at most this often. */
export const REFRESH_AFTER_MS = 10 * 60 * 1000
/** A disconnect can be undone for this long; the next sync after it deletes the token and library copy. */
export const PURGE_AFTER_MS = 60 * 60 * 1000
/** The most films one GET may ask about. */
const MAX_IDS = 500

/** One Plex server shared with the account, as of the last sync. */
export type PlexServer = { id: string; name: string; reachable: boolean; libraries: number }

export type PlexAccount = {
  tokenEnc: string | null
  state: Exclude<PlexState, 'unavailable'>
  servers: PlexServer[]
  checkedAt: string | null
  updatedAt: string
}

export type PlexFilmRow = { tmdbId: number; serverId: string; ratingKey: string }

export type PlexStore = {
  /** The household's Plex row; null before anyone has connected. */
  account(): Promise<PlexAccount | null>
  /** Saves a new sign-in as connected. */
  connect(tokenEnc: string): Promise<void>
  /** Sets the state in one UPDATE, only if the current state is one of `from`. */
  setState(state: PlexAccount['state'], from: PlexAccount['state'][]): Promise<void>
  saveSync(servers: PlexServer[], at: Date): Promise<void>
  upsertFilms(rows: PlexFilmRow[], seenAt: Date): Promise<void>
  /** Deletes a fully synced server's films that weren't seen in this run. */
  dropUnseen(serverId: string, before: Date): Promise<void>
  /** Deletes films from servers no longer shared with the account. */
  dropServersExcept(serverIds: string[]): Promise<void>
  films(tmdbIds: number[]): Promise<PlexFilmRow[]>
  /** Forgets the token and every film: the end of a disconnect. */
  purge(): Promise<void>
}

export type PlexDeps = { key: string | undefined; fetch?: typeof fetch; now?: () => Date }

// ---- token sealing -------------------------------------------------------

function keyBytes(key: string): Buffer {
  const bytes = Buffer.from(key, 'base64')
  if (bytes.length !== 32) throw new Error('PLEX_TOKEN_KEY must be 32 bytes, base64-encoded')
  return bytes
}

/** AES-256-GCM: "iv.tag.ciphertext", each base64. */
export function sealToken(token: string, key: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv)
  const ct = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), ct].map((b) => b.toString('base64')).join('.')
}

export function openToken(sealed: string, key: string): string {
  const parts = sealed.split('.')
  if (parts.length !== 3) throw new Error('sealed Plex token is malformed')
  const [iv, tag, ct] = parts.map((s) => Buffer.from(s, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
}

// ---- plex.tv and server calls -------------------------------------------

class PlexAuthError extends Error {}

function headers(token?: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'X-Plex-Product': PRODUCT,
    'X-Plex-Client-Identifier': PLEX_CLIENT_ID,
    ...(token ? { 'X-Plex-Token': token } : {}),
  }
}

async function plexJson(f: typeof fetch, url: string, init: RequestInit & { token?: string; timeoutMs?: number } = {}): Promise<unknown> {
  const { token, timeoutMs, ...rest } = init
  const res = await f(url, {
    ...rest,
    headers: headers(token),
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
  })
  if (res.status === 401) throw new PlexAuthError('Plex sign-in rejected')
  if (!res.ok) throw new Error(`Plex request failed with ${res.status}: ${url}`)
  return res.json()
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/** Starts Plex's PIN sign-in: the user approves it on app.plex.tv. */
export async function startPin(f: typeof fetch): Promise<{ pinId: number; authUrl: string }> {
  const pin = await plexJson(f, `${PLEX_TV}/pins?strong=true`, { method: 'POST' })
  if (!isObj(pin) || typeof pin.id !== 'number' || typeof pin.code !== 'string') throw new Error('Plex returned no PIN')
  const qs = new URLSearchParams({ clientID: PLEX_CLIENT_ID, code: pin.code, 'context[device][product]': PRODUCT })
  return { pinId: pin.id, authUrl: `https://app.plex.tv/auth#?${qs}` }
}

/** The token once the user has approved the PIN; null while still waiting. */
export async function checkPin(f: typeof fetch, pinId: number): Promise<string | null> {
  const pin = await plexJson(f, `${PLEX_TV}/pins/${pinId}`)
  return isObj(pin) && typeof pin.authToken === 'string' && pin.authToken ? pin.authToken : null
}

type Resource = { id: string; name: string; accessToken: string; uris: string[] }

/** Every Plex server the account can reach (its own and ones shared with it), best connection first. */
async function serverResources(f: typeof fetch, token: string): Promise<Resource[]> {
  const raw = await plexJson(f, `${PLEX_TV}/resources?includeHttps=1&includeRelay=1`, { token })
  // Not a list: a broken answer, not "nothing shared". Throw so the sync deletes nothing.
  if (!Array.isArray(raw)) throw new Error('Plex resources answer was not a list')
  const out: Resource[] = []
  for (const r of raw) {
    if (!isObj(r) || typeof r.provides !== 'string' || !r.provides.split(',').includes('server')) continue
    if (typeof r.clientIdentifier !== 'string' || typeof r.accessToken !== 'string') continue
    const conns = Array.isArray(r.connections) ? r.connections.filter(isObj) : []
    // Remote direct first, then relay; a local address only works on the server's own network.
    const rank = (c: Record<string, unknown>) => (c.local ? 2 : c.relay ? 1 : 0)
    const uris = conns.filter((c) => typeof c.uri === 'string').sort((a, b) => rank(a) - rank(b)).map((c) => c.uri as string)
    out.push({ id: r.clientIdentifier, name: typeof r.name === 'string' ? r.name : 'Plex server', accessToken: r.accessToken, uris })
  }
  return out
}

/** The first of a server's addresses that answers, with its movie library keys. */
async function movieSections(f: typeof fetch, server: Resource): Promise<{ uri: string; keys: string[] } | null> {
  for (const uri of server.uris) {
    try {
      const body = await plexJson(f, `${uri}/library/sections`, { token: server.accessToken, timeoutMs: SERVER_TIMEOUT_MS })
      const dirs = isObj(body) && isObj(body.MediaContainer) && Array.isArray(body.MediaContainer.Directory) ? body.MediaContainer.Directory : []
      return { uri, keys: dirs.filter((d) => isObj(d) && d.type === 'movie' && typeof d.key === 'string').map((d) => (d as { key: string }).key) }
    } catch (err) {
      console.error('plex: server address did not answer', server.name, err instanceof Error ? err.message : err)
    }
  }
  return null
}

/** One page of a movie library: TMDB id + Plex ratingKey for each film that has a TMDB guid. */
async function libraryPage(f: typeof fetch, uri: string, token: string, key: string, start: number) {
  const qs = new URLSearchParams({ type: '1', includeGuids: '1', 'X-Plex-Container-Start': String(start), 'X-Plex-Container-Size': String(PAGE_SIZE) })
  const body = await plexJson(f, `${uri}/library/sections/${key}/all?${qs}`, { token, timeoutMs: SERVER_TIMEOUT_MS })
  const mc = isObj(body) && isObj(body.MediaContainer) ? body.MediaContainer : {}
  const items = Array.isArray(mc.Metadata) ? mc.Metadata : []
  const films: { tmdbId: number; ratingKey: string }[] = []
  for (const m of items) {
    if (!isObj(m) || typeof m.ratingKey !== 'string' || !Array.isArray(m.Guid)) continue
    const tmdb = m.Guid.map((g) => (isObj(g) && typeof g.id === 'string' ? g.id.match(/^tmdb:\/\/(\d+)$/)?.[1] : undefined)).find(Boolean)
    if (tmdb) films.push({ tmdbId: Number(tmdb), ratingKey: m.ratingKey })
  }
  const total = typeof mc.totalSize === 'number' ? mc.totalSize : start + items.length
  return { films, done: items.length < PAGE_SIZE || start + items.length >= total }
}

/** Opens the film on app.plex.tv, which hands off to the Plex app where it's installed. */
export function plexFilmUrl(serverId: string, ratingKey: string): string {
  return `https://app.plex.tv/desktop/#!/server/${encodeURIComponent(serverId)}/details?key=${encodeURIComponent(`/library/metadata/${ratingKey}`)}`
}

/** Ends a disconnect once its undo window has passed: forgets the token and the films. */
async function purgeIfDue(store: PlexStore, account: PlexAccount, now: Date): Promise<boolean> {
  if (account.state !== 'disconnected' || !account.tokenEnc) return false
  if (now.getTime() - Date.parse(account.updatedAt) <= PURGE_AFTER_MS) return false
  await store.purge()
  return true
}

// ---- sync ----------------------------------------------------------------

export type PlexSyncSummary = { result: 'skipped' | 'purged' | 'expired' | 'synced'; servers?: number; films?: number; unreachable?: string[] }

/**
 * Copies which films are in each shared server's movie libraries. A server
 * that doesn't answer keeps yesterday's films (shown as "may be unavailable");
 * one that's no longer shared loses them. Safe to run twice.
 */
export async function syncPlex(store: PlexStore, deps: PlexDeps, opts: { deadline?: number } = {}): Promise<PlexSyncSummary> {
  const f = deps.fetch ?? fetch
  const now = deps.now?.() ?? new Date()
  const account = await store.account()
  if (!account || !deps.key) return { result: 'skipped' }
  if (account.state === 'disconnected') return (await purgeIfDue(store, account, now)) ? { result: 'purged' } : { result: 'skipped' }
  if (!account.tokenEnc) return { result: 'skipped' }

  let token: string
  try {
    token = openToken(account.tokenEnc, deps.key)
  } catch (err) {
    // PLEX_TOKEN_KEY changed, or the row was damaged: the household has to sign in again.
    console.error('plex: saved token could not be opened', err instanceof Error ? err.message : err)
    await store.setState('expired', ['connected'])
    return { result: 'expired' }
  }
  let resources: Resource[]
  try {
    resources = await serverResources(f, token)
  } catch (err) {
    if (err instanceof PlexAuthError) {
      await store.setState('expired', ['connected'])
      return { result: 'expired' }
    }
    throw err
  }

  const servers: PlexServer[] = []
  let films = 0
  for (const server of resources) {
    const previous = account.servers.find((s) => s.id === server.id)
    if (opts.deadline !== undefined && Date.now() > opts.deadline) {
      // Out of time: keep what we knew about this server.
      servers.push(previous ?? { id: server.id, name: server.name, reachable: false, libraries: 0 })
      continue
    }
    const found = await movieSections(f, server)
    if (!found) {
      servers.push({ id: server.id, name: server.name, reachable: false, libraries: previous?.libraries ?? 0 })
      continue
    }
    let complete = true
    // A library can hold a film twice (two editions or qualities): keep the first copy only.
    const seen = new Set<number>()
    try {
      for (const key of found.keys) {
        for (let start = 0; ; start += PAGE_SIZE) {
          if (opts.deadline !== undefined && Date.now() > opts.deadline) { complete = false; break }
          const page = await libraryPage(f, found.uri, server.accessToken, key, start)
          const fresh: typeof page.films = []
          for (const film of page.films) {
            if (seen.has(film.tmdbId)) continue
            seen.add(film.tmdbId)
            fresh.push(film)
          }
          if (fresh.length) await store.upsertFilms(fresh.map((x) => ({ ...x, serverId: server.id })), now)
          films += fresh.length
          if (page.done) break
        }
        if (!complete) break
      }
    } catch (err) {
      console.error('plex: library read failed', server.name, err instanceof Error ? err.message : err)
      complete = false
    }
    // Only a full read can say a film has gone.
    if (complete) await store.dropUnseen(server.id, now)
    servers.push({ id: server.id, name: server.name, reachable: complete, libraries: found.keys.length })
  }
  await store.dropServersExcept(resources.map((r) => r.id))
  await store.saveSync(servers, now)
  return { result: 'synced', servers: servers.length, films, unreachable: servers.filter((s) => !s.reachable).map((s) => s.name) }
}

// ---- route ---------------------------------------------------------------

function statusOf(account: PlexAccount | null): PlexStatus {
  if (!account || account.state === 'disconnected') return { state: 'disconnected', libraries: 0, checkedAt: null }
  return {
    state: account.state,
    libraries: account.servers.reduce((n, s) => n + s.libraries, 0),
    checkedAt: account.checkedAt,
  }
}

const UNAVAILABLE: PlexStatus = { state: 'unavailable', libraries: 0, checkedAt: null }

/** Films the household can watch on Plex, by TMDB id, from the stored rows. */
async function filmLinks(store: PlexStore, account: PlexAccount, ids: number[]): Promise<Record<string, PlexFilm>> {
  const out: Record<string, PlexFilm> = {}
  if (ids.length === 0 || account.state === 'disconnected') return out
  const reachable = new Map(account.servers.map((s) => [s.id, s.reachable]))
  for (const row of await store.films(ids)) {
    const stale = account.state === 'expired' || reachable.get(row.serverId) !== true
    const current = out[row.tmdbId]
    // Prefer a copy on a server that answered last time.
    if (!current || (current.stale && !stale)) out[row.tmdbId] = { url: plexFilmUrl(row.serverId, row.ratingKey), stale }
  }
  return out
}

function parseIds(value: unknown): number[] {
  if (typeof value !== 'string' || !value) return []
  return [...new Set(value.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_IDS)
}

/**
 * GET ?ids=1,2 → { status, films }. POST { action }:
 * start → { pinId, authUrl }; finish { pinId } → { pending } or { status };
 * refresh → { status } (re-syncs if stale); disconnect / undoDisconnect → { status }.
 */
export async function handlePlex(
  method: string | undefined, query: Record<string, unknown>, body: unknown, store: PlexStore | undefined, deps: PlexDeps,
): Promise<Result> {
  if (!store || !deps.key) {
    return method === 'GET'
      ? { status: 200, body: { status: UNAVAILABLE, films: {} } }
      : { status: 503, body: { error: 'Plex is not set up on this server' } }
  }
  const f = deps.fetch ?? fetch
  const now = deps.now?.() ?? new Date()
  const syncSoon = () => syncPlex(store, deps, { deadline: Date.now() + 20_000 }).catch((err) => console.error('plex: sync failed', err))
  try {
    if (method === 'GET') {
      let account = await store.account()
      // A disconnect past its undo window is finished here too, not only by the nightly run.
      if (account && (await purgeIfDue(store, account, now))) account = await store.account()
      return { status: 200, body: { status: statusOf(account), films: account ? await filmLinks(store, account, parseIds(query.ids)) : {} } }
    }
    if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } }

    const b = isObj(body) ? body : {}
    switch (b.action) {
      case 'start':
        return { status: 200, body: await startPin(f) }
      case 'finish': {
        if (!Number.isInteger(b.pinId)) return { status: 400, body: { error: 'pinId required' } }
        const token = await checkPin(f, b.pinId as number)
        if (!token) return { status: 200, body: { pending: true } }
        await store.connect(sealToken(token, deps.key))
        await syncSoon()
        return { status: 200, body: { status: statusOf(await store.account()) } }
      }
      case 'refresh': {
        const account = await store.account()
        const due = account?.state === 'connected' && (!account.checkedAt || now.getTime() - Date.parse(account.checkedAt) > REFRESH_AFTER_MS)
        if (due) await syncSoon()
        return { status: 200, body: { status: statusOf(due ? await store.account() : account) } }
      }
      case 'disconnect':
        await store.setState('disconnected', ['connected', 'expired'])
        return { status: 200, body: { status: statusOf(await store.account()) } }
      case 'undoDisconnect': {
        // Back to connected; if the sign-in has since stopped working, the next sync says so.
        const account = await store.account()
        if (account?.tokenEnc) await store.setState('connected', ['disconnected'])
        return { status: 200, body: { status: statusOf(await store.account()) } }
      }
      default:
        return { status: 400, body: { error: 'Unknown action' } }
    }
  } catch (err) {
    console.error('plex: request failed', err instanceof Error ? err.message : err)
    return { status: 502, body: { error: 'Plex request failed' } }
  }
}
