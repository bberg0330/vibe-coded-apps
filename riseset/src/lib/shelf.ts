import { planWeek, type ActiveClass, type Night, type Step, type Usage } from '../engine/week'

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
  startedOn?: string | null
  retiredOn?: string | null
}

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
export type Schedule = { label: string; tone: PillTone; filters: ('morning' | 'night' | 'addon')[] }

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Night-active classes the engine rotates (retinoids and exfoliating acids). */
export const isNightActive = (c: ActiveClass | null) => c === 'retinoid' || c === 'aha' || c === 'bha'

/** Monday 00:00 (local) of the week containing `now`. */
export function mondayOf(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
}

/** The plan for the week `weeksAhead` of this one; earlier nights keep the products they had. */
export function weekFor(shelf: ShelfRow[], pregnant: boolean, now: Date, weeksAhead = 0) {
  const monday = mondayOf(now)
  const weekStart = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weeksAhead * 7)
  return planWeek({ profile: { pregnant }, shelf, weekStart, today: now })
}

/** How far ahead to look for a product waiting its turn; same-kind products share a slot, so waits stay short. */
const MAX_WEEKS_AHEAD = 12

/** When Riseset schedules each item, in words ("Daily", "Mornings", "Tue · Sat", "Next week", "As needed"). */
export function schedules(shelf: ShelfRow[], pregnant: boolean, now: Date): Map<string, Schedule> {
  const plan = weekFor(shelf, pregnant, now)
  const morning = new Set(plan.morning.map((i) => i.id))
  // The next seven nights, so a night that has passed (or a product added midweek) never misleads.
  const weekday = (now.getDay() + 6) % 7
  const ahead = [...plan.nights.slice(weekday), ...weekFor(shelf, pregnant, now, 1).nights.slice(0, weekday)]
  const has = (n: Night, id: string) => n.steps.some((step) => step.id === id)
  const out = new Map<string, Schedule>()
  for (const item of shelf) {
    if (!item.inUse) {
      out.set(item.id, { label: 'Retired', tone: 'addon', filters: [] })
      continue
    }
    if (item.usage === 'as_needed') {
      out.set(item.id, { label: 'As needed', tone: 'addon', filters: ['addon'] })
      continue
    }
    const nights = ahead.filter((n) => has(n, item.id)).map((n) => (n.date.getDay() + 6) % 7).sort((a, b) => a - b)
    const nightDays = nights.length === 7 ? 'Nights' : nights.map((d) => DAY[d]).join(' · ')
    const am = morning.has(item.id)
    if (am && nights.length === 7) out.set(item.id, { label: 'Daily', tone: 'night', filters: ['morning', 'night'] })
    else if (am && nights.length) out.set(item.id, { label: `Mornings + ${nightDays}`, tone: 'night', filters: ['morning', 'night'] })
    else if (am) out.set(item.id, { label: 'Mornings', tone: 'morning', filters: ['morning'] })
    else if (nights.length) out.set(item.id, { label: nightDays, tone: 'night', filters: ['night'] })
    else {
      const weeks = firstWeekWith(shelf, item.id, pregnant, now, 1)
      // Waiting its turn, or left out by the engine (e.g. a retinoid while pregnant): that one only shows under All.
      if (weeks !== null) out.set(item.id, { label: weeks === 1 ? 'Next week' : `In ${weeks} weeks`, tone: 'night', filters: ['night'] })
      else out.set(item.id, { label: 'Not scheduled', tone: 'addon', filters: [] })
    }
  }
  return out
}

/** How many weeks from now (at least `from`) the product has a night, or null if never. */
function firstWeekWith(shelf: ShelfRow[], id: string, pregnant: boolean, now: Date, from = 0): number | null {
  for (let w = from; w <= MAX_WEEKS_AHEAD; w++) {
    if (weekFor(shelf, pregnant, now, w).nights.some((n) => n.active?.id === id)) return w
  }
  return null
}

/** Shelf sections in Figma order; add-ons (as needed) get their own. */
export function sections(shelf: ShelfRow[]): { title: string; items: ShelfRow[] }[] {
  const inUse = shelf.filter((i) => i.inUse)
  const addOns = inUse.filter((i) => i.usage === 'as_needed')
  const routine = inUse.filter((i) => i.usage !== 'as_needed')
  return [
    { title: 'Cleanse', items: routine.filter((i) => i.step === 'cleanse') },
    { title: 'Treat', items: routine.filter((i) => i.step === 'treat' || i.step === 'other') },
    { title: 'Moisturise & protect', items: routine.filter((i) => i.step === 'moisturise' || i.step === 'protect') },
    { title: 'Add-ons', items: addOns },
  ].filter((s) => s.items.length)
}

/** `change` says whether the night holds the new product, another product that moved, or is as before. */
export type ActiveNight = { day: string; date: number; name: string; change: 'new' | 'moved' | 'unchanged' }

/**
 * What the "Added to your shelf" screen shows: each day of the first week the
 * product has a night (this one, usually), which nights are active, and
 * whether each active night changed because of `addedId`.
 */
export function fitsYourWeek(before: ShelfRow[], after: ShelfRow[], addedId: string, pregnant: boolean, now: Date) {
  const weeksAhead = firstWeekWith(after, addedId, pregnant, now) ?? 0
  const nightsBefore = weekFor(before, pregnant, now, weeksAhead).nights
  const nightsAfter = weekFor(after, pregnant, now, weeksAhead).nights
  const today = now.toDateString()
  const days = nightsAfter.map((n: Night, d) => ({ day: DAY[d], date: n.date.getDate(), active: n.kind === 'active', today: n.date.toDateString() === today }))
  const activeNights: ActiveNight[] = nightsAfter.flatMap((n, d) =>
    n.active
      ? [{ day: DAY[d], date: n.date.getDate(), name: n.active.name, change: n.active.id === addedId ? 'new' : nightsBefore[d]?.active?.id === n.active.id ? 'unchanged' : 'moved' }]
      : [],
  )
  const added = after.find((i) => i.id === addedId)
  // The other night actives it now shares the week with (it never shares a night).
  const others = nightsAfter.flatMap((n) => (n.active && n.active.id !== addedId && isNightActive(n.active.activeClass) ? [n.active] : []))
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
