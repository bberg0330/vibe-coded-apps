// src/data/ratings.ts
//
// Pure rules for post-film ratings and "whose pick". No store import, so the
// shared reducer (storeReducer.ts, also used by api/store.ts) can use it.
import type { Rating, WatchEntry } from '../types.js'
import type { Profile } from './profiles.js'

/** The prompt only asks about movie nights from the last 30 days. */
export const RATING_PROMPT_WINDOW_DAYS = 30
/** At most this many films in one prompt, newest first. */
export const RATING_PROMPT_MAX = 5
/** When TMDB gave no runtime, a film counts as over two hours after ✓. */
export const FALLBACK_RUNTIME_MIN = 120

const DAY_MS = 24 * 60 * 60 * 1000

/** What each rating looks like, in the order the buttons show. */
export const RATING_OPTIONS: { value: Exclude<Rating, 'notWatched'>; glyph: string; label: string; spoken: string }[] = [
  { value: 'down', glyph: '👎', label: 'Nope', spoken: 'Didn’t like it' },
  { value: 'up', glyph: '👍', label: 'Liked', spoken: 'Liked it' },
  { value: 'love', glyph: '❤️', label: 'Loved', spoken: 'Loved it' },
]

/** "👍 Liked it" — how someone else's rating reads under a row. */
export function describeRating(rating: Rating): string {
  if (rating === 'notWatched') return 'Didn’t watch'
  const o = RATING_OPTIONS.find((r) => r.value === rating)!
  return `${o.glyph} ${o.spoken}`
}

export function glyphFor(rating: Rating): string {
  return rating === 'notWatched' ? 'Didn’t watch' : RATING_OPTIONS.find((r) => r.value === rating)!.glyph
}

export function ratingOf(entry: WatchEntry, profileId: string): Rating | undefined {
  return entry.ratings?.[profileId]
}

/** Other people's ratings show only once you've rated this viewing or skipped it. */
export function canSeeOthers(entry: WatchEntry, profileId: string): boolean {
  return ratingOf(entry, profileId) !== undefined || (entry.ratingPromptDone ?? []).includes(profileId)
}

/** True once the film should be over: ✓ time + runtime (or two hours). */
export function isOver(entry: WatchEntry, now: number): boolean {
  if (entry.watchedAt === null) return false
  const runtime = typeof entry.runtimeMin === 'number' && entry.runtimeMin > 0 ? entry.runtimeMin : FALLBACK_RUNTIME_MIN
  return now >= Date.parse(entry.watchedAt) + runtime * 60_000
}

/**
 * The movie nights the prompt should ask this profile about, newest first:
 * ✓ watches (they have `pickedBy`) from the last 30 days whose film is over,
 * that this profile hasn't rated or skipped. Capped at RATING_PROMPT_MAX.
 */
export function pendingRatings(history: WatchEntry[], profileId: string, now: number): (WatchEntry & { watchedAt: string })[] {
  return history
    .filter((e): e is WatchEntry & { watchedAt: string } => e.watchedAt !== null)
    .filter((e) => e.pickedBy !== undefined)
    .filter((e) => now - Date.parse(e.watchedAt) <= RATING_PROMPT_WINDOW_DAYS * DAY_MS)
    .filter((e) => isOver(e, now))
    .filter((e) => ratingOf(e, profileId) === undefined && !(e.ratingPromptDone ?? []).includes(profileId))
    .sort((a, b) => Date.parse(b.watchedAt) - Date.parse(a.watchedAt))
    .slice(0, RATING_PROMPT_MAX)
}

/**
 * For a rewatch: each profile's most recent real rating of this film from
 * earlier viewings ("Didn't watch" doesn't carry — they may be there this time).
 */
export function carriedRatings(history: WatchEntry[], tmdbId: number): Record<string, Rating> {
  const carried: Record<string, Rating> = {}
  const earlier = history
    .filter((e) => e.movie.tmdbId === tmdbId)
    .sort((a, b) => (a.watchedAt === null ? -Infinity : Date.parse(a.watchedAt)) - (b.watchedAt === null ? -Infinity : Date.parse(b.watchedAt)))
  for (const e of earlier) {
    for (const [profile, rating] of Object.entries(e.ratings ?? {})) {
      if (rating !== 'notWatched') carried[profile] = rating
    }
  }
  return carried
}

/** The newest viewing of a film with a date, or null. */
export function latestDatedWatch(history: WatchEntry[], tmdbId: number): (WatchEntry & { watchedAt: string }) | null {
  let best: (WatchEntry & { watchedAt: string }) | null = null
  for (const e of history) {
    if (e.movie.tmdbId !== tmdbId || e.watchedAt === null) continue
    if (!best || Date.parse(e.watchedAt) >= Date.parse(best.watchedAt)) best = e as WatchEntry & { watchedAt: string }
  }
  return best
}

/** The film's latest movie night, else its Seen before entry: the viewing the film screen rates. */
export function latestWatch(history: WatchEntry[], tmdbId: number): WatchEntry | null {
  return latestDatedWatch(history, tmdbId) ?? history.find((e) => e.movie.tmdbId === tmdbId && e.watchedAt === null) ?? null
}

/** True when the value is one of the four ratings (for untrusted input). */
export function isRating(value: unknown): value is Rating {
  return value === 'down' || value === 'up' || value === 'love' || value === 'notWatched'
}

/** "Last night", "Sat 5 Dec" — when the film was watched, relative to now. */
export function nightLabel(watchedAt: string, now = new Date()): string {
  const d = new Date(watchedAt)
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (days <= 0) return 'Tonight'
  if (days === 1) return 'Last night'
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString(undefined, sameYear
    ? { weekday: 'short', day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' })
}
function startOfDay(d: Date): number { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }

/** "your pick" / "Brian's pick", or null when nobody is recorded. */
export function pickLabel(entry: WatchEntry, me: string, profiles: Profile[]): string | null {
  if (!entry.pickedBy) return null
  if (entry.pickedBy === me) return 'your pick'
  const name = profiles.find((p) => p.id === entry.pickedBy)?.name
  return name ? `${name}’s pick` : null
}

/** Others' ratings of this viewing, "Brian: 👍 Liked it", once you can see them. */
export function othersLine(entry: WatchEntry, me: string, profiles: Profile[]): string | null {
  if (!canSeeOthers(entry, me)) return null
  const parts = profiles
    .filter((p) => p.id !== me && entry.ratings?.[p.id] !== undefined)
    .map((p) => `${p.name}: ${describeRating(entry.ratings![p.id])}`)
  return parts.length ? parts.join(' · ') : null
}


/** The Home prompt for the sweep shows only when at least this many films are waiting. */
export const RATE_PAST_PROMPT_MIN = 5

/**
 * The films the "Rate past films" sweep asks this profile about, one viewing
 * per film: its latest movie night, else its Seen before entry. A film is left
 * out once you've rated any viewing of it, skipped that viewing, or while a
 * movie night of it hasn't finished yet. Movie nights come first, newest
 * first, then Seen before, most recently marked first.
 */
export function pastToRate(history: WatchEntry[], profileId: string, now: number): WatchEntry[] {
  const byFilm = new Map<number, WatchEntry[]>()
  for (const e of history) byFilm.set(e.movie.tmdbId, [...(byFilm.get(e.movie.tmdbId) ?? []), e])
  const dated: (WatchEntry & { watchedAt: string })[] = []
  const undated: WatchEntry[] = []
  for (const [tmdbId, viewings] of byFilm) {
    if (viewings.some((e) => ratingOf(e, profileId) !== undefined)) continue
    const target = latestWatch(viewings, tmdbId)!
    if ((target.ratingPromptDone ?? []).includes(profileId)) continue
    if (target.watchedAt === null) undated.push(target)
    else if (isOver(target, now)) dated.push(target as WatchEntry & { watchedAt: string })
  }
  dated.sort((a, b) => Date.parse(b.watchedAt) - Date.parse(a.watchedAt))
  // Seen before entries are appended as they're marked, so later in history = more recent.
  undated.sort((a, b) => history.indexOf(b) - history.indexOf(a))
  return [...dated, ...undated]
}

const ratePastPromptKey = (profileId: string) => `mn.ratePastPrompted.${profileId}`

/** True once this profile has been shown the Home prompt on this device. Never throws. */
export function ratePastPrompted(profileId: string): boolean {
  try { return localStorage.getItem(ratePastPromptKey(profileId)) === '1' } catch { return false }
}

/** Remembers the Home prompt as shown. A storage failure means it may show once more at worst. */
export function markRatePastPrompted(profileId: string): void {
  try { localStorage.setItem(ratePastPromptKey(profileId), '1') } catch { /* shown again at worst */ }
}

/**
 * Whose turn it is to pick, by strict alternation: whoever didn't pick the most
 * recent movie night with a recorded pick (✓ watches; Log a film and Seen before
 * have none). Only nights before `before` count, if given. Null until the first pick.
 */
export function whoseTurn(history: WatchEntry[], profiles: Profile[], at?: string): string | null {
  // Turn as of `at` (default: after every pick). Picks are per night: an earlier
  // pick on the same local night as `at` makes that night's picker the answer.
  // Two-person household: the turn passes to the other profile.
  const atMs = at === undefined ? undefined : Date.parse(at)
  let last: { pickedBy: string; ms: number } | null = null
  for (const e of history) {
    if (e.watchedAt === null || !e.pickedBy) continue
    const ms = Date.parse(e.watchedAt)
    if (atMs !== undefined && ms >= atMs) continue
    if (!last || ms >= last.ms) last = { pickedBy: e.pickedBy, ms }
  }
  if (!last || !profiles.some((p) => p.id === last.pickedBy)) return null
  if (atMs !== undefined && new Date(last.ms).toDateString() === new Date(atMs).toDateString()) return last.pickedBy
  return profiles.find((p) => p.id !== last.pickedBy)?.id ?? null
}

/** "Your turn to pick" / "Brian’s turn to pick", or null when nobody's turn is known. */
export function turnLine(turn: string | null, me: string | null, profiles: Profile[]): string | null {
  if (!turn) return null
  if (turn === me) return 'Your turn to pick'
  const name = profiles.find((p) => p.id === turn)?.name
  return name ? `${name}’s turn to pick` : null
}
