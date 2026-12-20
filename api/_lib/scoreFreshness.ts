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

type Dated = { released?: string | null; year?: number | null }

/**
 * The settling rule, one row per kind of film, written once for both places that apply it:
 * in code (stillSettling, for the Rotten Tomatoes sync) and in the database (settlingFilters,
 * for the OMDb sync's due list). The rows don't overlap, so order doesn't matter, and each
 * row's `covers` says in code what the null checks in its `filter` say in the database: change
 * one, change the other on the same line. (`released` is never '': parseReleaseDate saves null.)
 */
function settlingRule(now: Date) {
  const since = settlingSince(now)
  const sinceYear = settlingSinceYear(now)
  return [
    // A release date decides when we have one (a film not out yet counts too).
    { covers: (f: Dated) => Boolean(f.released), isSettling: (f: Dated) => f.released! >= since,
      filter: `released.gte.${since}` },
    // Without one, the year: this year's and last year's films (rows saved before release dates were).
    { covers: (f: Dated) => !f.released && f.year != null, isSettling: (f: Dated) => f.year! >= sinceYear,
      filter: `released.is.null,year.gte.${sinceYear}` },
    // With neither, yes: TMDB leaves a film undated until it's announced, so it's usually one
    // not out yet, and a refresh saves its date once TMDB has one.
    { covers: (f: Dated) => !f.released && f.year == null, isSettling: () => true,
      filter: 'released.is.null,year.is.null' },
  ]
}

/** Do a film's scores still move? See settlingRule. */
export function stillSettling(film: Dated, now: Date): boolean {
  return settlingRule(now).some((row) => row.covers(film) && row.isSettling(film))
}

/** The settling rule as PostgREST conditions on `released` and `year`, one per kind of film (OR them). */
export function settlingFilters(now: Date): string[] {
  return settlingRule(now).map((row) => row.filter)
}

/**
 * A TMDB release date as YYYY-MM-DD, or null when it's missing or malformed. Kept as a string:
 * YYYY-MM-DD dates compare correctly as text, which is how stillSettling compares them.
 */
export function parseReleaseDate(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
}
