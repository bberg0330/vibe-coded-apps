import { getMovieGenres } from '../api/tmdb'

/** Film genres remembered in this browser, so taste can be worked out without a lookup per film. */
const KEY = 'mn.genres'

let cache: Map<number, string[]> | null = null

function load(): Map<number, string[]> {
  if (cache) return cache
  cache = new Map()
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (raw && typeof raw === 'object') {
      for (const [id, genres] of Object.entries(raw)) {
        // Stored data is untrusted: keep only arrays of strings.
        if (Array.isArray(genres) && genres.every((g) => typeof g === 'string')) cache.set(Number(id), genres)
      }
    }
  } catch { /* unreadable: start empty */ }
  return cache
}

/** A film's genres, or undefined when we haven't looked it up yet. */
export function cachedGenres(tmdbId: number): string[] | undefined {
  return load().get(tmdbId)
}

/** Forgets what's in memory (tests; localStorage is cleared separately). */
export function resetGenreCache(): void {
  cache = null
}

/**
 * Looks up and remembers the genres of films not yet known, a few at a time so the
 * app's own requests aren't crowded out. A failed lookup is skipped and tried again next time.
 */
export async function rememberGenres(
  tmdbIds: number[], lookup: (tmdbId: number) => Promise<string[]> = getMovieGenres, batchSize = 4,
): Promise<void> {
  const known = load()
  const missing = [...new Set(tmdbIds)].filter((id) => !known.has(id))
  for (let i = 0; i < missing.length; i += batchSize) {
    await Promise.all(missing.slice(i, i + batchSize).map(async (id) => {
      try { known.set(id, await lookup(id)) } catch { /* tried again next time */ }
    }))
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(known))) } catch { /* storage full: still works this visit */ }
  }
}
