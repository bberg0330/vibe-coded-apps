import SunCalc from 'suncalc'
import type { Place } from './place'

/** Morning ("rise") or Night ("set"). */
export type Mode = 'morning' | 'night'
/** Which colours the app shows; follows the sun. */
export type Theme = Mode
/** Which routine Today shows; follows the reminders. */
export type Routine = Mode

/** A time of day, as minutes after midnight (e.g. 21:30 is 1290). */
export type MinuteOfDay = number

/** The user's two reminder times; they decide which routine Today shows. */
export type Reminders = { morning: MinuteOfDay; evening: MinuteOfDay }

export const DEFAULT_REMINDERS: Reminders = { morning: 7 * 60 + 30, evening: 21 * 60 + 30 }

/** The night routine shows from this long before the evening reminder. */
export const NIGHT_LEAD_MINUTES = 120

/** The night routine keeps showing until this long before the morning reminder, so a 1am bedtime still sees it. */
export const MORNING_LEAD_MINUTES = 180

const DAY = 24 * 60
const wrap = (m: number) => ((m % DAY) + DAY) % DAY

/**
 * Which routine Today shows at `now`: night from 2 hours before the evening
 * reminder until 3 hours before the morning reminder, morning otherwise.
 * Handles windows that cross midnight in either direction.
 */
export function routineAt(now: Date, reminders: Reminders = DEFAULT_REMINDERS): Routine {
  const minutes = now.getHours() * 60 + now.getMinutes()
  const nightStart = wrap(reminders.evening - NIGHT_LEAD_MINUTES)
  const morningStart = wrap(reminders.morning - MORNING_LEAD_MINUTES)
  const inNight =
    nightStart > morningStart
      ? minutes >= nightStart || minutes < morningStart
      : minutes >= nightStart && minutes < morningStart
  return inNight ? 'night' : 'morning'
}

/** True after midnight while the night routine still shows, so "tonight" is the evening before. */
export function isLastNightStill(now: Date, reminders: Reminders): boolean {
  return routineAt(now, reminders) === 'night' && now.getHours() * 60 + now.getMinutes() < reminders.evening - NIGHT_LEAD_MINUTES
}

/** The user's theme choice in Settings. */
export type ThemePreference = 'sun' | 'morning' | 'night'

/**
 * The look at `now`: Morning colours between sunrise and sunset, Night
 * colours otherwise, unless the user pinned one. Near the poles, where the
 * sun may not rise or set, it falls back to the sun's altitude.
 */
export function themeAt(now: Date, place: Place, preference: ThemePreference = 'sun'): Theme {
  if (preference !== 'sun') return preference
  const { sunrise, sunset } = SunCalc.getTimes(now, place.lat, place.lon)
  if (Number.isNaN(sunrise.getTime()) || Number.isNaN(sunset.getTime())) {
    return SunCalc.getPosition(now, place.lat, place.lon).altitude > 0 ? 'morning' : 'night'
  }
  return now >= sunrise && now < sunset ? 'morning' : 'night'
}
