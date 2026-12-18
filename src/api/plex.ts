import { apiFetch } from '../data/session'
import type { PlexFilm, PlexState, PlexStatus } from '../types'

const STATES: PlexState[] = ['disconnected', 'connected', 'expired', 'unavailable']
const UNKNOWN: PlexStatus = { state: 'unavailable', libraries: 0, checkedAt: null }

/** Our own API's answer, checked: anything malformed reads as "Plex not set up". */
export function parseStatus(value: unknown): PlexStatus {
  if (typeof value !== 'object' || value === null) return UNKNOWN
  const v = value as Record<string, unknown>
  if (!STATES.includes(v.state as PlexState)) return UNKNOWN
  return {
    state: v.state as PlexState,
    libraries: typeof v.libraries === 'number' ? v.libraries : 0,
    checkedAt: typeof v.checkedAt === 'string' ? v.checkedAt : null,
  }
}

function parseFilms(value: unknown): Map<number, PlexFilm> {
  const out = new Map<number, PlexFilm>()
  if (typeof value !== 'object' || value === null) return out
  for (const [id, f] of Object.entries(value)) {
    const film = f as Record<string, unknown> | null
    // Only ever link to Plex's own web app.
    if (film && typeof film.url === 'string' && film.url.startsWith('https://app.plex.tv/') && Number.isInteger(Number(id))) {
      out.set(Number(id), { url: film.url, stale: film.stale === true })
    }
  }
  return out
}

/** The connection, and which of these films are on Plex. */
export async function getPlex(tmdbIds: number[]): Promise<{ status: PlexStatus; films: Map<number, PlexFilm> }> {
  const res = await apiFetch(`/api/plex?ids=${tmdbIds.join(',')}`)
  if (!res.ok) throw new Error(`Plex request failed with ${res.status}`)
  const body = (await res.json()) as { status?: unknown; films?: unknown }
  return { status: parseStatus(body?.status), films: parseFilms(body?.films) }
}

async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await apiFetch('/api/plex', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Plex request failed with ${res.status}`)
  const json = (await res.json()) as unknown
  return typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {}
}

/** Starts Plex sign-in: open `authUrl`, then poll `finishPlexSignIn(pinId)`. */
export async function startPlexSignIn(): Promise<{ pinId: number; authUrl: string }> {
  const b = await post({ action: 'start' })
  if (typeof b.pinId !== 'number' || typeof b.authUrl !== 'string' || !b.authUrl.startsWith('https://app.plex.tv/')) {
    throw new Error('Plex sign-in could not start')
  }
  return { pinId: b.pinId, authUrl: b.authUrl }
}

/** The new status once the user approved, or null while Plex is still waiting. */
export async function finishPlexSignIn(pinId: number): Promise<PlexStatus | null> {
  const b = await post({ action: 'finish', pinId })
  return b.pending === true ? null : parseStatus(b.status)
}

/** Re-syncs the libraries if the last check is old (Settings opening). */
export const refreshPlex = async () => parseStatus((await post({ action: 'refresh' })).status)
export const disconnectPlex = async () => parseStatus((await post({ action: 'disconnect' })).status)
export const undoDisconnectPlex = async () => parseStatus((await post({ action: 'undoDisconnect' })).status)
