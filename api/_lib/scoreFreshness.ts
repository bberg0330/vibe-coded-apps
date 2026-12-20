// When a film's saved scores are worth re-reading. Scores move while a film is new and
// settle within weeks of release, so both nightly syncs (OMDb and Rotten Tomatoes) re-read a
// film weekly until 90 days after its release date, then never again. A film with no date or
// year yet (usually one not out yet) is re-read weekly until TMDB dates it.

const DAY_MS = 86_400_000

/** A film's scores still move until this long after release; after it, they're settled. */
export const SETTLED_AFTER_DAYS = 90
/** How often a film whose scores still move is re-read. */
export const REFRESH_EVERY_DAYS = 7

/** The earliest release date (YYYY-MM-DD) whose scores still move. */
export function settlingSince(now: Date): string {
  return new Date(now.getTime() - SETTLED_AFTER_DAYS * DAY_MS).toISOString().slice(0, 10)
}

/** The earliest year whose films still count as settling when there's no release date: this year and last. */
export function settlingSinceYear(now: Date): number {
  return now.getUTCFullYear() - 1
}

/**
 * Do a film's scores still move? From its release date when we have one (a film not out yet
 * counts too); without one, from its year: this year's and last year's films. With neither, yes:
 * TMDB leaves a film undated until it's announced, so it's usually one not out yet, and a
 * refresh saves its date once TMDB has one.
 */
export function stillSettling(film: { released?: string | null; year?: number | null }, now: Date): boolean {
  if (film.released) return film.released >= settlingSince(now)
  if (film.year == null) return true
  return film.year >= settlingSinceYear(now)
}

/**
 * A TMDB release date as YYYY-MM-DD, or null when it's missing or malformed. Kept as a string:
 * YYYY-MM-DD dates compare correctly as text, which is how stillSettling compares them.
 */
export function parseReleaseDate(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}
