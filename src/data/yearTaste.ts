// "Your taste" on Your Year: the genres the household watched most, and the one it liked best.
//
// Pure: genres come from `genresFor` (the browser's genre cache), so films not looked up yet are unknown.
import type { WatchEntry } from '../types.js'

/** Genres shown as "most watched". */
export const TOP_GENRES = 3
/** A genre needs this many rated films before it can be "Loved most". */
export const MIN_RATED_FOR_LOVED = 3
/** The card needs genres for at least this share of the year's films... */
export const MIN_COVERAGE = 0.8
/** ...and at least this many films with known genres. */
export const MIN_KNOWN_FILMS = 5

export type GenreCount = { genre: string; films: number }
export type LovedGenre = { genre: string; liked: number; rated: number }
export type YearTaste = { top: GenreCount[]; loved: LovedGenre | null }

const isLiked = (r: string) => r === 'up' || r === 'love'

/**
 * Taste for the films in `inYear`, or null while too few have known genres to say anything fair.
 * A film counts once under each of its genres. A film is "liked" when everyone who rated it liked it;
 * "didn't watch it" is no opinion. Ties go to the genre with more films, then A to Z.
 */
export function yearTaste(inYear: WatchEntry[], genresFor: (tmdbId: number) => string[] | undefined): YearTaste | null {
  const watched = new Map<string, number>()
  const rated = new Map<string, [number, number]>() // genre -> [liked films, rated films]
  let known = 0
  for (const entry of inYear) {
    const genres = [...new Set(genresFor(entry.movie.tmdbId) ?? [])]
    if (genres.length === 0) continue
    known++
    const opinions = Object.values(entry.ratings ?? {}).filter((r) => r !== 'notWatched')
    const liked = opinions.length > 0 && opinions.every(isLiked)
    for (const genre of genres) {
      watched.set(genre, (watched.get(genre) ?? 0) + 1)
      if (opinions.length === 0) continue
      const [l, n] = rated.get(genre) ?? [0, 0]
      rated.set(genre, [l + (liked ? 1 : 0), n + 1])
    }
  }
  if (known < MIN_KNOWN_FILMS || known / inYear.length < MIN_COVERAGE) return null

  const top = [...watched]
    .map(([genre, films]) => ({ genre, films }))
    .sort((a, b) => b.films - a.films || a.genre.localeCompare(b.genre))
    .slice(0, TOP_GENRES)

  const loved = [...rated]
    .filter(([, [, n]]) => n >= MIN_RATED_FOR_LOVED)
    .map(([genre, [liked, n]]) => ({ genre, liked, rated: n }))
    .sort((a, b) => b.liked / b.rated - a.liked / a.rated
      || (watched.get(b.genre) ?? 0) - (watched.get(a.genre) ?? 0) || a.genre.localeCompare(b.genre))[0] ?? null

  return { top, loved }
}
