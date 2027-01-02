import { indexedDbRecord, type RecordBackend } from './householdDb'

/**
 * Each profile's last recommendation list, kept on this device so the home row can draw at launch and
 * with no signal. It says what the household watched last, so it is wiped when the session locks.
 */
export type RememberedList = {
  /** The request the list answers (source film and rule): a list for another film is never shown. */
  key: string
  list: unknown
  /** When it arrived, in ms since the epoch. */
  savedAt: number
}
type ByProfile = Record<string, RememberedList>

/** How long a remembered list may be shown. */
export const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000
/** Launch waits for the read, so a storage hang must not hold the app up. */
const READ_LIMIT_MS = 300

const deviceRecord = indexedDbRecord<ByProfile>('recommendations')
let backend: RecordBackend<ByProfile> = deviceRecord
let held: ByProfile = {}
/** The read at launch. Writes wait for it, as each one writes every profile's list. */
let reading: Promise<void> = Promise.resolve()
/** Bumped by a wipe, so a read still on its way can't bring the lists back. */
let generation = 0

/** Empties memory and, for a test of storage itself, swaps the backend. */
export function resetRememberedListsForTests(next: RecordBackend<ByProfile> | null = null): void {
  backend = next ?? deviceRecord
  held = {}
  reading = Promise.resolve()
  generation++
}

/** Reads the lists from the device, ready for `rememberedList`. Never rejects, and gives up after a moment. */
export async function loadRememberedLists(): Promise<void> {
  const startedIn = generation
  reading = backend.get().then((saved) => {
    // A list that arrived from the server meanwhile is newer than the saved one.
    if (generation === startedIn && saved && typeof saved === 'object') held = { ...saved, ...held }
  }).catch(() => { /* no storage: nothing is remembered */ })
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([reading, new Promise<void>((resolve) => { timer = setTimeout(resolve, READ_LIMIT_MS) })])
  clearTimeout(timer)
}

/** The list this profile last got for `key`, if it is recent enough to show. */
export function rememberedList(profileId: string, key: string): unknown {
  const saved = held[profileId]
  return saved?.key === key && Date.now() - saved.savedAt < REMEMBER_MS ? saved.list : undefined
}

/** Keeps `list` as this profile's only remembered one. */
export function rememberList(profileId: string, key: string, list: unknown): void {
  const saved = held[profileId]
  if (saved?.key === key && saved.list === list) return
  held = { ...held, [profileId]: { key, list, savedAt: Date.now() } }
  const writtenIn = generation
  void reading
    .then(() => (generation === writtenIn ? backend.put(held) : undefined))
    .catch(() => { /* not kept: the next launch waits for the server */ })
}

/** Forgets every profile's list. Called when the session locks. */
export async function clearRememberedLists(): Promise<void> {
  generation++
  held = {}
  try { await backend.remove() } catch { /* nothing more to do */ }
}
