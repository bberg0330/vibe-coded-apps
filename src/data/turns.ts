// Pure rules for whose turn it is to pick tonight's film. No store import.
// Assumes a two-person household: the turn passes to the other profile.
import type { WatchEntry } from '../types.js'
import type { Profile } from './profiles.js'

/**
 * Whose turn it is to pick, by strict alternation: whoever didn't pick the most
 * recent movie night with a recorded pick (✓ watches; Log a film and Seen before
 * have none). With `at`, only picks before then count, and an earlier pick on the
 * same local night as `at` makes that night's picker the answer. Null until the
 * first pick, or when the last picker isn't a known profile.
 */
export function whoseTurn(history: WatchEntry[], profiles: Profile[], at?: string): string | null {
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

/** "your" on your own device, "Brian’s" otherwise; null for an unknown profile. */
export function possessive(id: string, me: string | null, profiles: Profile[]): string | null {
  if (id === me) return 'your'
  const name = profiles.find((p) => p.id === id)?.name
  return name ? `${name}’s` : null
}

const capitalise = (s: string) => s[0].toUpperCase() + s.slice(1)

/** "Your turn to pick" / "Brian’s turn to pick", or null when nobody's turn is known. */
export function turnLine(turn: string | null, me: string | null, profiles: Profile[]): string | null {
  const who = turn === null ? null : possessive(turn, me, profiles)
  return who ? `${capitalise(who)} turn to pick` : null
}

/** Help text under the Change-whose-pick options. */
export function pickHint(turn: string | null, me: string | null, profiles: Profile[]): string {
  const who = turn === null ? null : possessive(turn, me, profiles)
  return who
    ? `It was ${who} turn. Change it if you swapped — the next turn follows.`
    : 'The next turn follows whoever picked.'
}
