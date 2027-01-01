/** Calendar days as YYYY-MM-DD strings, shared by the API and the app. */

/** A YYYY-MM-DD day as a local-calendar Date (the form the engine expects). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** A local-calendar Date as YYYY-MM-DD. */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** `day` moved by `n` calendar days. */
export function addDays(day: string, n: number): string {
  const d = parseDay(day)
  return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}

/** Calendar days from `from` to `to`; rounding absorbs the daylight-saving hour. */
export const daysBetween = (from: string, to: string) => Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000)

/** Monday = 0 … Sunday = 6. */
export const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** "Friday" */
export const weekdayName = (day: string) => DAY_NAMES[parseDay(day).getDay()]
