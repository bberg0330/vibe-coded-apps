/** Morning ("rise") or Night ("set"): the app's two brand modes, which double as light and dark themes. */
export type Mode = 'morning' | 'night'

/** Night mode starts this long before the user's evening reminder. */
export const NIGHT_LEAD_MINUTES = 120

/** Default evening reminder, as minutes after midnight (9:30pm). */
export const DEFAULT_EVENING_REMINDER = 21 * 60 + 30

/** Morning reminder default (7:30am); before this, it's still the previous night. */
export const DEFAULT_MORNING_REMINDER = 7 * 60 + 30

/**
 * Which mode to show at `now`. Night runs from 2 hours before the evening
 * reminder until 3 hours before the morning reminder, so someone opening the
 * app at 1am still sees their night routine.
 */
export function modeAt(
  now: Date,
  eveningReminder = DEFAULT_EVENING_REMINDER,
  morningReminder = DEFAULT_MORNING_REMINDER,
): Mode {
  const minutes = now.getHours() * 60 + now.getMinutes()
  const nightStart = eveningReminder - NIGHT_LEAD_MINUTES
  const morningStart = Math.max(0, morningReminder - 180)
  return minutes >= nightStart || minutes < morningStart ? 'night' : 'morning'
}
