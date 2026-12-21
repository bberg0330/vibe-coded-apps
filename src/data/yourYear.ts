import type { Rating, WatchEntry } from '../types'
import type { Profile } from './profiles'

/** A picker needs this many rated picks in a year before "Who chose best" scores them. */
export const MIN_RATED_PICKS = 3

const liked = (r: Rating) => r === 'up' || r === 'love'
/** Ratings that count: "didn't watch" isn't an opinion. */
const opinions = (e: WatchEntry): Rating[] => Object.values(e.ratings ?? {}).filter((r) => r !== 'notWatched')

/** Dated movie nights only (Seen before has no date), oldest first. */
function nights(history: WatchEntry[]): DatedEntry[] {
  return history
    .filter((e): e is DatedEntry => e.watchedAt !== null)
    .sort((a, b) => Date.parse(a.watchedAt) - Date.parse(b.watchedAt))
}

/** A movie night: a history entry with a date. */
type DatedEntry = WatchEntry & { watchedAt: string }

const localYear = (iso: string) => new Date(iso).getFullYear()

/** Years with at least one dated movie night, newest first (local time). */
export function recapYears(history: WatchEntry[]): number[] {
  return [...new Set(nights(history).map((e) => localYear(e.watchedAt)))].sort((a, b) => b - a)
}

/** The dated movie nights of one year (local time), oldest first. */
export function yearNights(history: WatchEntry[], year: number): WatchEntry[] {
  return nights(history).filter((e) => localYear(e.watchedAt) === year)
}

/** Local Monday 00:00 of the week `iso` falls in, as a day number (days since epoch, local). */
function weekStart(iso: string): number {
  const d = new Date(iso)
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
  return Math.round(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate()) / 86_400_000)
}

export type PickerScore = { profileId: string; liked: number; rated: number; share: number | null }
export type Streak = { weeks: number; from: string; to: string }
export type TopFilm = { entry: DatedEntry; likedBy: string[] }

export type YearRecap = {
  year: number
  films: number
  /** Total minutes over films with a known runtime. */
  minutes: number
  /** Films whose runtime is known (the rest are left out of hours). */
  timedFilms: number
  /** Profile order; `share` is null below MIN_RATED_PICKS. */
  pickers: PickerScore[]
  /** Longest run of consecutive weeks with a movie night, ending in this year. */
  streak: Streak | null
  /** Most 👍 (❤️ counts as 👍); several on a tie; empty when nothing was rated. */
  topFilms: TopFilm[]
  /** Month index (0–11) with the most nights; a tie goes to the later month. */
  busiestMonth: { month: number; nights: number } | null
}

/** Minutes over the nights whose runtime is known, and how many those are. */
function yearTotals(inYear: DatedEntry[]): { minutes: number; timedFilms: number } {
  const runtimes = inYear.map((e) => e.runtimeMin).filter((m): m is number => typeof m === 'number')
  return { minutes: runtimes.reduce((a, b) => a + b, 0), timedFilms: runtimes.length }
}

/** Films and minutes for one year: what the Rewind card shows, without the full recap. */
export function yearSummary(history: WatchEntry[], year: number): { films: number; minutes: number } {
  const inYear = nights(history).filter((e) => localYear(e.watchedAt) === year)
  return { films: inYear.length, minutes: yearTotals(inYear).minutes }
}

export function yearRecap(history: WatchEntry[], year: number, profiles: Profile[]): YearRecap {
  const all = nights(history)
  const inYear = all.filter((e) => localYear(e.watchedAt) === year)

  const { minutes, timedFilms } = yearTotals(inYear)

  const pickers = profiles.map(({ id }) => {
    const rated = inYear.filter((e) => e.pickedBy === id && opinions(e).length > 0)
    const likedNights = rated.filter((e) => opinions(e).every(liked)).length
    return { profileId: id, liked: likedNights, rated: rated.length, share: rated.length >= MIN_RATED_PICKS ? likedNights / rated.length : null }
  })

  // Runs are built over all history, so one crossing New Year counts in the year it ends.
  const runs: { weeks: number; from: string; to: string; lastWeek: number }[] = []
  for (const e of all) {
    const w = weekStart(e.watchedAt)
    const run = runs[runs.length - 1]
    if (run && w === run.lastWeek) run.to = e.watchedAt
    else if (run && w === run.lastWeek + 7) { run.weeks++; run.lastWeek = w; run.to = e.watchedAt }
    else runs.push({ weeks: 1, from: e.watchedAt, to: e.watchedAt, lastWeek: w })
  }
  let streak: Streak | null = null
  for (const r of runs) {
    // >= : on a tie, the later run.
    if (localYear(r.to) === year && (!streak || r.weeks >= streak.weeks)) streak = { weeks: r.weeks, from: r.from, to: r.to }
  }

  const scored = inYear
    // Only current profiles count, so a stale id can't tip a tie or the "both" label.
    .map((entry) => ({ entry, likedBy: profiles.map((p) => p.id).filter((id) => { const r = entry.ratings?.[id]; return r !== undefined && liked(r) }) }))
    .filter((f) => f.likedBy.length > 0)
  const best = Math.max(0, ...scored.map((f) => f.likedBy.length))
  const topFilms = scored.filter((f) => f.likedBy.length === best)

  const perMonth = new Array<number>(12).fill(0)
  for (const e of inYear) perMonth[new Date(e.watchedAt).getMonth()]++
  let busiestMonth: YearRecap['busiestMonth'] = null
  perMonth.forEach((n, month) => { if (n > 0 && (!busiestMonth || n >= busiestMonth.nights)) busiestMonth = { month, nights: n } })

  return { year, films: inYear.length, minutes, timedFilms, pickers, streak, topFilms, busiestMonth }
}

/** "81" hours, rounded to the nearest hour. */
export const hours = (minutes: number) => Math.round(minutes / 60)
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export const monthName = (m: number) => new Date(2000, m, 1).toLocaleDateString('en-GB', { month: 'long' })
