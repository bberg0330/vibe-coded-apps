import { parseDay } from './days'

export type CheckinKind = 'week1' | 'week4'
/** From `GET /api/me`: the day the profile was made, and which check-ins are answered. */
export type Checkins = { startedOn: string; answered: CheckinKind[] }

/** Each check-in shows from its first day until its last, counted from the start day. */
const WINDOWS: { kind: CheckinKind; from: number; to: number }[] = [
  { kind: 'week1', from: 7, to: 14 },
  { kind: 'week4', from: 28, to: 35 },
]

const dayNumber = (startedOn: string, today: string) =>
  Math.round((parseDay(today).getTime() - parseDay(startedOn).getTime()) / 86_400_000)

/** The check-in to show today, if any: unanswered, in its window, and not put off until tomorrow today. */
export function dueCheckin(checkins: Checkins | null, today: string, snoozedOn: string | null): CheckinKind | null {
  if (!checkins || snoozedOn === today) return null
  const n = dayNumber(checkins.startedOn, today)
  return WINDOWS.find((w) => n >= w.from && n <= w.to && !checkins.answered.includes(w.kind))?.kind ?? null
}

const SNOOZE_KEY = 'riseset:checkin-snoozed'
/** The day "Not now" was last tapped, kept per device. */
export function readSnoozed(): string | null {
  try { return localStorage.getItem(SNOOZE_KEY) } catch { return null }
}
export function saveSnoozed(day: string) {
  try { localStorage.setItem(SNOOZE_KEY, day) } catch { /* private mode: the card just comes back */ }
}
