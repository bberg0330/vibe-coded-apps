import { isNightActive, newSpell, planWeek, type ActiveClass, type Night, type PlanDates, type Step, type Usage } from '../engine/week'
import { isoDay, parseDay, weekdayIndex } from './days'
import type { Week } from './today'

/** A shelf item as `GET /api/me` returns it. */
export type ShelfRow = {
  id: string
  productId: string | null
  brand: string | null
  name: string
  step: Step
  activeClass: ActiveClass | null
  usage: Usage
  inUse: boolean
} & Partial<PlanDates>

/** A catalogue product as `GET /api/products` returns it. */
export type Product = {
  id: string
  brand: string
  name: string
  step: Step
  activeClass: ActiveClass | null
  keyIngredients: string[]
  defaultUsage: Usage
}

/** Which colour the schedule pill uses (Figma "Product Row" use variant). */
export type PillTone = 'morning' | 'night' | 'addon'
/** Which Shelf filters show an item: Morning, Night or Add-ons (All shows everything). */
export type Schedule = { label: string; tone: PillTone; filters: ('morning' | 'night' | 'addon')[]; /** Nothing plans it: retired, or not scheduled. */ off?: true }

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Monday 00:00 (local) of the week containing `now`. */
export function mondayOf(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - weekdayIndex(now))
}

/** What the server's plan depends on besides the shelf, so plans made here match it. */
export type PlanContext = {
  pregnant: boolean
  today: Date
  /** The first night a change to the night actives applies (YYYY-MM-DD): tonight, or tomorrow once tonight's is ticked. */
  changesOn: string
  /** The first night of each recovery pause from irritated skin (YYYY-MM-DD). */
  pauseStarts: string[]
}

/** The context from `GET /api/week`, or from the device's date when there is no current one. */
export function planContext(week: Week | null, pregnant: boolean, now = new Date()): PlanContext {
  const today = week?.today ?? isoDay(now)
  return { pregnant, today: parseDay(today), changesOn: week?.changesOn ?? today, pauseStarts: week?.pauseStarts ?? [] }
}

/** The plan for the week `weeksAhead` of this one; earlier nights keep the products they had. */
export function weekFor(shelf: ShelfRow[], { pregnant, today, pauseStarts }: PlanContext, weeksAhead = 0) {
  const monday = mondayOf(today)
  const weekStart = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weeksAhead * 7)
  // The engine takes check-ins; these are the ones that would start those pauses.
  const skinCheckins = pauseStarts.map((day) => ({ day: parseDay(day), feeling: 'red' as const }))
  return planWeek({ profile: { pregnant }, shelf, weekStart, today, skinCheckins })
}

/** How far ahead to look for a product waiting its turn; same-kind products share a slot, so waits stay short. */
const MAX_WEEKS_AHEAD = 12

/** When Riseset schedules each item, in words ("Daily", "Mornings", "Tue · Sat", "Next week", "As needed"). */
export function schedules(shelf: ShelfRow[], ctx: PlanContext): Map<string, Schedule> {
  const plan = weekFor(shelf, ctx)
  const morning = new Set(plan.morning.map((i) => i.id))
  // The next seven nights, so a night that has passed (or a product added midweek) never misleads.
  const weekday = weekdayIndex(ctx.today)
  const ahead = [...plan.nights.slice(weekday), ...weekFor(shelf, ctx, 1).nights.slice(0, weekday)]
  const has = (n: Night, id: string) => n.steps.some((step) => step.id === id)
  const out = new Map<string, Schedule>()
  for (const item of shelf) {
    if (!item.inUse) {
      out.set(item.id, { label: 'Retired', tone: 'addon', filters: [], off: true })
      continue
    }
    if (item.usage === 'as_needed') {
      out.set(item.id, { label: 'As needed', tone: 'addon', filters: ['addon'] })
      continue
    }
    const nights = ahead.filter((n) => has(n, item.id)).map((n) => weekdayIndex(n.date)).sort((a, b) => a - b)
    const nightDays = nights.length === 7 ? 'Nights' : nights.map((d) => DAY[d]).join(' · ')
    const am = morning.has(item.id)
    if (am && nights.length === 7) out.set(item.id, { label: 'Daily', tone: 'night', filters: ['morning', 'night'] })
    else if (am && nights.length) out.set(item.id, { label: `Mornings + ${nightDays}`, tone: 'night', filters: ['morning', 'night'] })
    else if (am) out.set(item.id, { label: 'Mornings', tone: 'morning', filters: ['morning'] })
    else if (nights.length) out.set(item.id, { label: nightDays, tone: 'night', filters: ['night'] })
    else {
      const weeks = firstWeekWith(shelf, item.id, ctx, 1)
      // Waiting its turn, or left out by the engine (e.g. a retinoid while pregnant): that one only shows under All.
      if (weeks !== null) out.set(item.id, { label: weeks === 1 ? 'Next week' : `In ${weeks} weeks`, tone: 'night', filters: ['night'] })
      else out.set(item.id, { label: 'Not scheduled', tone: 'addon', filters: [], off: true })
    }
  }
  return out
}

/** How many weeks from now (at least `from`) the product has a night, or null if never. */
function firstWeekWith(shelf: ShelfRow[], id: string, ctx: PlanContext, from = 0): number | null {
  for (let w = from; w <= MAX_WEEKS_AHEAD; w++) {
    if (weekFor(shelf, ctx, w).nights.some((n) => n.active?.id === id)) return w
  }
  return null
}

/** The shelf once `ids` are retired on that day (YYYY-MM-DD). */
export const withRetired = (shelf: ShelfRow[], ids: string[], on: string): ShelfRow[] =>
  shelf.map((i) => (ids.includes(i.id) ? { ...i, inUse: false, retiredOn: on } : i))

/** The item back in the routine with this usage, as the server would save it: only a night active waits for the next open night. */
export const putBack = (item: ShelfRow, usage: Usage, ctx: PlanContext): ShelfRow =>
  ({ ...item, usage, inUse: true, ...newSpell(item, isNightActive(item) ? ctx.changesOn : isoDay(ctx.today)) })

/** The usage a product gets when it goes back in the week: its own, unless that would leave it unscheduled. */
export function usageInWeek(shelf: ShelfRow[], item: ShelfRow, ctx: PlanContext): Usage {
  return isOff(withItem(shelf, putBack(item, item.usage, ctx)), item.id, ctx) ? 'auto' : item.usage
}

const isOff = (shelf: ShelfRow[], id: string, ctx: PlanContext) => schedules(shelf, ctx).get(id)?.off === true

/** The shelf with `item` in place of its old entry, or added at the end. */
export const withItem = (shelf: ShelfRow[], item: ShelfRow): ShelfRow[] =>
  shelf.some((i) => i.id === item.id) ? shelf.map((i) => (i.id === item.id ? item : i)) : [...shelf, item]

/** Shelf sections in Figma order; add-ons (as needed) and retired products get their own. */
export function sections(shelf: ShelfRow[]): { title: string; items: ShelfRow[] }[] {
  const inUse = shelf.filter((i) => i.inUse)
  const addOns = inUse.filter((i) => i.usage === 'as_needed')
  const routine = inUse.filter((i) => i.usage !== 'as_needed')
  return [
    { title: 'Cleanse', items: routine.filter((i) => i.step === 'cleanse') },
    { title: 'Treat', items: routine.filter((i) => i.step === 'treat' || i.step === 'other') },
    { title: 'Moisturise & protect', items: routine.filter((i) => i.step === 'moisturise' || i.step === 'protect') },
    { title: 'Add-ons', items: addOns },
    { title: 'Retired', items: shelf.filter((i) => !i.inUse) },
  ].filter((s) => s.items.length)
}

/** The week strip's chips for these nights. */
const dayChips = (nights: Night[], { today }: PlanContext) =>
  nights.map((n, d) => ({ day: DAY[d], date: n.date.getDate(), active: n.kind === 'active', today: isoDay(n.date) === isoDay(today) }))

/** Is this a night active Riseset fits into the week's active nights? */
const takesActiveNights = (i: Pick<ShelfRow, 'activeClass' | 'step' | 'usage'>) => isNightActive(i) && (i.usage === 'auto' || i.usage === 'night')

/** How many weeks count as "already scheduled": this one and the next. */
const SOON_WEEKS = 2

/**
 * The products that would compete with `item` for the same nights: every one of
 * its kind in the routine, or none if that kind has no night from today to the
 * end of next week.
 */
export function sameKindScheduled(shelf: ShelfRow[], item: Pick<ShelfRow, 'activeClass' | 'step' | 'usage'> & { id?: string }, ctx: PlanContext): ShelfRow[] {
  if (!takesActiveNights(item) || (ctx.pregnant && item.activeClass === 'retinoid')) return []
  const others = shelf.filter((i) => i.id !== item.id && i.inUse && takesActiveNights(i) && i.activeClass === item.activeClass)
  const nights = Array.from({ length: SOON_WEEKS }, (_, w) => weekFor(shelf, ctx, w).nights).flat()
  return nights.some((n) => n.date >= ctx.today && others.some((i) => i.id === n.active?.id)) ? others : []
}

/** What a product's sheet says and offers (Figma "Product sheet — …"). `left-out` reuses the not-scheduled words without the button, as scheduling it wouldn't help. */
export type SheetState = 'in-use' | 'not-scheduled' | 'no-room' | 'left-out' | 'retired'

export function sheetState(shelf: ShelfRow[], item: ShelfRow, ctx: PlanContext): SheetState {
  if (!item.inUse) return 'retired'
  if (!isOff(shelf, item.id, ctx)) return 'in-use'
  if (!isOff(withItem(shelf, putBack(item, 'auto', ctx)), item.id, ctx)) return 'not-scheduled'
  // Retinoids and BHAs always get a night, so only an AHA can find both nights taken.
  return isNightActive(item) && item.activeClass === 'aha' ? 'no-room' : 'left-out'
}

/**
 * This week if the product `id` takes turns: the day chips, and who gets each
 * active night. When its first turn is later, that night is added at the end.
 */
export function turnsPreview(shelf: ShelfRow[], id: string, ctx: PlanContext) {
  const nights = weekFor(shelf, ctx).nights
  const label = (n: Night) => DAY[weekdayIndex(n.date)]
  const turns = nights.flatMap((n) => (n.active ? [{ when: label(n), name: n.active.name }] : []))
  const weeks = firstWeekWith(shelf, id, ctx)
  if (weeks) {
    const first = weekFor(shelf, ctx, weeks).nights.find((n) => n.active?.id === id)!
    const when = weeks === 1 ? `Next ${label(first)}` : `${label(first)} ${first.date.getDate()} ${MONTH[first.date.getMonth()]}`
    turns.push({ when, name: first.active!.name })
  }
  return { days: dayChips(nights, ctx), turns }
}

/** `change` says whether the night holds the new product, another product that moved, or is as before. */
export type ActiveNight = { day: string; date: number; name: string; change: 'new' | 'moved' | 'unchanged' }

/**
 * What the "Added to your shelf" screen shows: each day of the first week the
 * product has a night (this one, usually), which nights are active, and
 * whether each active night changed because of `addedId`.
 */
export function fitsYourWeek(before: ShelfRow[], after: ShelfRow[], addedId: string, ctx: PlanContext) {
  const weeksAhead = firstWeekWith(after, addedId, ctx) ?? 0
  const nightsBefore = weekFor(before, ctx, weeksAhead).nights
  const nightsAfter = weekFor(after, ctx, weeksAhead).nights
  const days = dayChips(nightsAfter, ctx)
  const activeNights: ActiveNight[] = nightsAfter.flatMap((n, d) =>
    n.active
      ? [{ day: DAY[d], date: n.date.getDate(), name: n.active.name, change: n.active.id === addedId ? 'new' : nightsBefore[d]?.active?.id === n.active.id ? 'unchanged' : 'moved' }]
      : [],
  )
  const added = after.find((i) => i.id === addedId)
  // The other night actives it now shares the week with (it never shares a night); not one it has just replaced.
  const others = nightsAfter.flatMap((n) => (n.active && n.active.id !== addedId && n.active.inUse !== false && isNightActive(n.active) ? [n.active] : []))
  const scheduled = nightsAfter.some((n) => n.active?.id === addedId)
  const keptApartFrom = added && scheduled ? others[0] ?? null : null
  // Did any night not holding the new product change?
  const othersMoved = nightsAfter.some((n, d) => n.active?.id !== addedId && n.active?.id !== nightsBefore[d]?.active?.id)
  return { days, activeNights, keptApartFrom, scheduled, othersMoved, weeksAhead }
}

export const ACTIVE_LABEL: Record<ActiveClass, string> = {
  retinoid: 'Retinoid',
  aha: 'AHA',
  bha: 'BHA',
  vitamin_c: 'Vitamin C',
  benzoyl_peroxide: 'Benzoyl peroxide',
}

/** An active inside a sentence: "It also has an AHA (glycolic or lactic acid)." */
export const ACTIVE_PHRASE: Record<ActiveClass, string> = {
  retinoid: 'a retinoid',
  aha: 'an AHA (glycolic or lactic acid)',
  bha: 'a BHA (salicylic acid)',
  vitamin_c: 'vitamin C',
  benzoyl_peroxide: 'benzoyl peroxide',
}

/** The one-line usage hint under a product's ingredients. */
export function activeHint(c: ActiveClass | null): string | null {
  switch (c) {
    case 'retinoid':
      return 'Strong active. Use at night, two or three times a week to start.'
    case 'aha':
    case 'bha':
      return 'Exfoliating acid. Riseset keeps it to one or two nights, apart from retinoids.'
    case 'vitamin_c':
      return 'Antioxidant. Best in the morning, under sunscreen.'
    case 'benzoyl_peroxide':
      return 'Spot fighter. Riseset uses it in the morning, away from retinoids.'
    default:
      return null
  }
}

export const USAGE_OPTIONS: { value: Usage; label: string }[] = [
  { value: 'auto', label: 'Let Riseset schedule it' },
  { value: 'morning', label: 'Every morning' },
  { value: 'night', label: 'Every night' },
  { value: 'as_needed', label: 'Only when I need it' },
]

export const STEP_OPTIONS: { value: Step; label: string }[] = [
  { value: 'cleanse', label: 'Cleanser' },
  { value: 'treat', label: 'Treatment or serum' },
  { value: 'moisturise', label: 'Moisturiser' },
  { value: 'protect', label: 'Sunscreen' },
  { value: 'other', label: 'Something else' },
]

export const ACTIVE_OPTIONS: { value: ActiveClass | null; label: string }[] = [
  { value: null, label: 'None of these, or not sure' },
  { value: 'retinoid', label: 'Retinol or retinal' },
  { value: 'aha', label: 'AHA (glycolic or lactic acid)' },
  { value: 'bha', label: 'BHA (salicylic acid)' },
  { value: 'vitamin_c', label: 'Vitamin C' },
  { value: 'benzoyl_peroxide', label: 'Benzoyl peroxide' },
]
