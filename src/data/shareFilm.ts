// Sharing a film: the link that opens its screen, and the phone's share sheet (or a copy) to send it.
import { hashFor } from '../router'
import type { Movie } from '../types'

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

/** The link that opens the film's screen on this site: `<origin>/#/movie/<title>-<id>`. */
export function filmShareUrl(movie: Pick<Movie, 'tmdbId' | 'title'>, origin: string = window.location.origin): string {
  return `${origin}/${hashFor({ kind: 'cast', movie: movie as Movie })}`
}

/** "Heat (1995) on Movie Night": a title and year only, so nothing is spoiled. */
export function filmShareText(movie: Pick<Movie, 'title' | 'year'>): string {
  return `${movie.year ? `${movie.title} (${movie.year})` : movie.title} on Movie Night`
}

type ShareEnv = {
  share?: (data: { title: string; text: string; url: string }) => Promise<void>
  writeText?: (text: string) => Promise<void>
}

/**
 * Sends the film's link through the phone's share sheet; without one (desktop, some browsers)
 * copies it instead. Closing the share sheet is "cancelled", not a failure.
 */
export async function shareFilm(
  movie: Pick<Movie, 'tmdbId' | 'title' | 'year'>,
  env: ShareEnv = {
    share: typeof navigator.share === 'function' ? (d) => navigator.share(d) : undefined,
    writeText: navigator.clipboard?.writeText ? (t) => navigator.clipboard.writeText(t) : undefined,
  },
): Promise<ShareResult> {
  const url = filmShareUrl(movie)
  if (env.share) {
    try {
      await env.share({ title: movie.title, text: filmShareText(movie), url })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled'
      // A share sheet that errors out is no reason to give up: try the copy.
    }
  }
  if (!env.writeText) return 'failed'
  try {
    await env.writeText(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
