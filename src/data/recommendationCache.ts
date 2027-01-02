/**
 * An in-memory cache of the server's recommendation lists, so the home screen can show one at once
 * (the app starts the request at launch and whenever the film the row is based on changes, and coming
 * back to Search reuses it).
 * Memory only: it is gone on reload. What the device keeps between launches is in rememberedLists.ts.
 */

/** How long a list is reused before the server is asked again. */
export const LIST_FRESH_MS = 10 * 60 * 1000

type Entry = { promise: Promise<unknown>; value?: unknown; at?: number }
const entries = new Map<string, Entry>()

function fresh(entry: Entry): boolean {
  return entry.at === undefined || Date.now() - entry.at < LIST_FRESH_MS
}

/**
 * The list under `key`: the one held (or already on its way), else a new `load()`.
 * A failed load is forgotten at once, so the next call tries again.
 */
export function loadCached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const held = entries.get(key)
  if (held && fresh(held)) return held.promise as Promise<T>
  const entry: Entry = { promise: load() }
  entries.set(key, entry)
  entry.promise.then(
    (value) => { entry.value = value; entry.at = Date.now() },
    () => { if (entries.get(key) === entry) entries.delete(key) },
  )
  return entry.promise as Promise<T>
}

/** The list under `key` if it has already arrived and is still fresh, else undefined. */
export function peekCached<T>(key: string): T | undefined {
  const held = entries.get(key)
  return held && held.at !== undefined && fresh(held) ? (held.value as T) : undefined
}

export function resetRecommendationCache(): void {
  entries.clear()
}
