/** Morning ("rise") or Night ("set"): the app's two brand modes, which double as light and dark themes. */
export type Mode = 'morning' | 'night'

/** A time of day, as minutes after midnight (e.g. 21:30 is 1290). */
export type MinuteOfDay = number

/** The user's two reminder times; they set when each mode begins. */
export type Reminders = { morning: MinuteOfDay; evening: MinuteOfDay }

export const DEFAULT_REMINDERS: Reminders = { morning: 7 * 60 + 30, evening: 21 * 60 + 30 }

/** Night mode starts this long before the evening reminder. */
export const NIGHT_LEAD_MINUTES = 120

/** Night mode lasts until this long before the morning reminder, so a 1am bedtime still shows the night routine. */
export const MORNING_LEAD_MINUTES = 180

const DAY = 24 * 60
const wrap = (m: number) => ((m % DAY) + DAY) % DAY

/**
 * Which mode to show at `now`: Night from 2 hours before the evening reminder
 * until 3 hours before the morning reminder, Morning the rest of the day.
 * Handles windows that cross midnight in either direction.
 */
export function modeAt(now: Date, reminders: Reminders = DEFAULT_REMINDERS): Mode {
  const minutes = now.getHours() * 60 + now.getMinutes()
  const nightStart = wrap(reminders.evening - NIGHT_LEAD_MINUTES)
  const morningStart = wrap(reminders.morning - MORNING_LEAD_MINUTES)
  const inNight =
    nightStart > morningStart
      ? minutes >= nightStart || minutes < morningStart
      : minutes >= nightStart && minutes < morningStart
  return inNight ? 'night' : 'morning'
}
