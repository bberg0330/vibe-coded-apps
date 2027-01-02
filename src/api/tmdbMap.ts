// Pure TMDB response shapes and mappers, shared by the browser client and the
// server-side lookup handlers (api/_lib). No env, no fetch — keep it that way.
import type { Movie, CastMember } from '../types'

export type TmdbMovie = {
  id: number
  title: string
  release_date?: string
  poster_path: string | null
  popularity: number
  overview?: string
  vote_average?: number
  vote_count?: number
}

/** One entry of a person's `movie_credits`: the film, and who they are in it ('' when TMDB doesn't say). */
export type TmdbCredit = TmdbMovie & { character?: string }

/** Not "Self-Help Guru" or "Archive Clerk", which are parts. */
const AS_THEMSELVES = /^\W*(self(?!-\w)|myself|himself|herself|themsel(f|ves))\b/i
const ARCHIVE_FOOTAGE = /\barchiv(e|al|ed)\s+(footage|photos?|audio|material|recordings?|sound|images?|clips?)\b/i

/**
 * Whether a credit is a part the person played, rather than an appearance as themselves
 * ("Self", "Self - Host", "Himself") or in archive footage ("(archive footage)", "(Archival Photo)").
 */
export function isRole({ character }: TmdbCredit): boolean {
  return !AS_THEMSELVES.test(character ?? '') && !ARCHIVE_FOOTAGE.test(character ?? '')
}

export type TmdbCast = {
  id: number
  name: string
  character: string
  profile_path: string | null
  order: number
}

/** TMDB sends '' for unknown release dates; Number('') is 0, so guard explicitly. */
function yearOf(releaseDate?: string): number | null {
  if (!releaseDate) return null
  const year = Number(releaseDate.slice(0, 4))
  return Number.isFinite(year) && year > 0 ? year : null
}

export function toMovie(raw: TmdbMovie): Movie {
  return {
    tmdbId: raw.id,
    title: raw.title,
    year: yearOf(raw.release_date),
    posterPath: raw.poster_path,
    popularity: raw.popularity ?? 0,
    tomatometer: null,
    popcornmeter: null,
    availability: { streaming: [], rent: [] },
    overview: raw.overview?.trim() || null,
    voteAverage: raw.vote_average ?? 0,
    voteCount: raw.vote_count ?? 0,
  }
}

/** A film's `runtime` from `/movie/{id}`, in whole minutes; null when TMDB doesn't know it (0 or missing). */
export function toRuntime({ runtime }: { runtime?: unknown }): number | null {
  return typeof runtime === 'number' && Number.isFinite(runtime) && runtime > 0 ? Math.round(runtime) : null
}

/** TMDB credits, mapped and sorted by billing order (lowest `order` first). */
export function toCast(raw: TmdbCast[]): CastMember[] {
  return raw
    .map((c) => ({
      tmdbId: c.id,
      name: c.name,
      character: c.character,
      profilePath: c.profile_path,
      order: c.order,
    }))
    .sort((a, b) => a.order - b.order)
}
