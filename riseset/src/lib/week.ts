import { ACTIVE_LABEL } from './shelf'
import { parseDay, weekdayName } from './days'
import type { Feeling, Week, WeekNight } from './today'

/** Where a night sits relative to today. */
export type NightWhen = 'past' | 'tonight' | 'upcoming'

export const nightWhen = (night: WeekNight, today: string): NightWhen =>
  night.date < today ? 'past' : night.date === today ? 'tonight' : 'upcoming'

/** "Mon" */
export const shortDay = (day: string) => weekdayName(day).slice(0, 3)

/** True when the shelf has no night actives, so every night is a simple one. */
export const isQuietWeek = (week: Week) => week.recovery === null && week.nights.every((n) => n.kind === 'recovery')

/** "Retinoid", "Exfoliate", "Recovery" or, in a quiet week, "Simple night". */
export function nightTitle(night: WeekNight, quiet: boolean) {
  if (night.active?.activeClass) return night.active.activeClass === 'retinoid' ? 'Retinoid' : 'Exfoliate'
  return quiet ? 'Simple night' : 'Recovery'
}

/** "Retinal serum, ceramide cream": an active night leads with its active and leaves out the cleanser. */
export function nightProducts(night: WeekNight) {
  const { active } = night
  const shown = active ? [active, ...night.steps.filter((s) => s.id !== active.id && s.step !== 'cleanse')] : night.steps
  return shown.map((s) => s.name).join(', ')
}

/** The Recovery card: "Recovery nights through Fri" and when actives come back. */
export function recoveryCopy(week: Week) {
  if (!week.recovery) return null
  const { through } = week.recovery
  const back = week.ahead.find((n) => n.date > through && n.kind === 'active')
  return {
    title: `Recovery nights through ${shortDay(through)}`,
    body: back ? `Your actives come back on ${weekdayName(back.date)}.` : 'Your actives come back after that.',
  }
}

/** One line on the "Plan updated" screen. */
export type PlanChange = { when: string; text: string }

/**
 * What a check-in changed, comparing the next seven nights before and after:
 * each active night that became recovery, then the first active night back.
 */
export function planChanges(before: WeekNight[], after: WeekNight[], today: string): PlanChange[] {
  const label = (day: string) => (day === today ? 'Tonight' : shortDay(day))
  const name = (n: WeekNight) => (n.active?.activeClass ? ACTIVE_LABEL[n.active.activeClass] : 'Active')
  const swapped = before.filter((b) => b.kind === 'active' && after.find((n) => n.date === b.date)?.kind === 'recovery')
  const changes = swapped.map((b) => ({ when: label(b.date), text: `${name(b)} → recovery night` }))
  const back = swapped.length ? after.find((n) => n.date > swapped.at(-1)!.date && n.kind === 'active') : undefined
  if (back) changes.push({ when: label(back.date), text: `${name(back)} is back, if your skin feels calm` })
  return changes
}

/** The Adjust sheet's answers, in Figma's order. */
export const ADJUST_OPTIONS: { value: Feeling; label: string }[] = [
  { value: 'tight', label: 'Tight or flaky' },
  { value: 'red', label: 'Red or stinging' },
  { value: 'breakout', label: 'Breaking out more than usual' },
  { value: 'fine', label: 'Actually, it’s fine' },
]

/** Header line on "Plan updated" for an irritated answer. */
export const planUpdatedLead = (feeling: Feeling) =>
  `${feeling === 'tight' ? 'Tight or flaky' : 'Red or stinging'} skin usually means your barrier needs a break. Here’s what changed.`

/** Day number for the strip: "15". */
export const dateNumber = (day: string) => parseDay(day).getDate()
