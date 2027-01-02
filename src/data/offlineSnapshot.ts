import type { Store } from '../types'
import type { StoredScoreMap } from './scores'
import { indexedDbRecord, type RecordBackend } from './householdDb'

/**
 * The last household data this device saw, kept in IndexedDB so the app can open with no signal.
 * Read-only fallback: nothing here is ever sent back, and it is wiped when the session locks
 * (it is the household's history, so it must not outlive the passcode).
 */
export type SavedHousehold = {
  store: Store
  scores: StoredScoreMap
  /** ISO time the snapshot was written. */
  savedAt: string
}

export type SnapshotBackend = RecordBackend<SavedHousehold>

/** Writes are batched: a burst of ops (or the score cache filling) becomes one write. */
const SAVE_DELAY_MS = 1500

const indexedDbBackend: SnapshotBackend = indexedDbRecord('snapshot')

let backend: SnapshotBackend = indexedDbBackend
let timer: ReturnType<typeof setTimeout> | null = null
/** Bumped by a wipe, so a save already scheduled or in flight can tell it was overtaken. */
let generation = 0

export function setSnapshotBackendForTests(next: SnapshotBackend | null): void {
  backend = next ?? indexedDbBackend
  if (timer) clearTimeout(timer)
  timer = null
  generation++
}

function usable(): boolean {
  return backend !== indexedDbBackend || typeof indexedDB !== 'undefined'
}

/** The saved snapshot, or null when there is none or storage is unavailable (private mode, old browser). */
export async function loadSavedHousehold(): Promise<SavedHousehold | null> {
  if (!usable()) return null
  try {
    const saved = await backend.get()
    return saved && typeof saved === 'object' && saved.store ? saved : null
  } catch {
    return null
  }
}

/**
 * Saves what `read` returns shortly from now. `read` runs when the timer fires, not now,
 * so the write holds the newest state however many changes piled up. Returning null skips the write.
 */
export function scheduleSnapshotSave(read: () => Omit<SavedHousehold, 'savedAt'> | null): void {
  if (!usable()) return
  if (timer) clearTimeout(timer)
  const scheduledIn = generation
  timer = setTimeout(() => {
    timer = null
    if (scheduledIn !== generation) return
    const current = read()
    if (!current) return
    const value: SavedHousehold = { ...current, savedAt: new Date().toISOString() }
    backend.put(value).catch(() => { /* a snapshot that fails to save just means no offline copy */ })
  }, SAVE_DELAY_MS)
}

/** Deletes the snapshot and cancels any save waiting to run. Called when the session locks. */
export async function clearSavedHousehold(): Promise<void> {
  generation++
  if (timer) clearTimeout(timer)
  timer = null
  if (!usable()) return
  try { await backend.remove() } catch { /* nothing more to do */ }
}
