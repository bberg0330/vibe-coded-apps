/**
 * Riseset's routine engine: turns a user's shelf into a week of morning and
 * night routines. Pure and deterministic, so every safety rule is tested.
 *
 * Rules (see riseset/CLAUDE.md "Safety"):
 * - At most 2 active nights a week to start, never two actives on one night,
 *   and a recovery night after every active night.
 * - Retinoids and exfoliating acids are night-only; at most one morning
 *   active (vitamin C first, else benzoyl peroxide).
 * - A moisturiser or sunscreen with vitamin C keeps its everyday place, active
 *   nights included; vitamin C there doesn't count as an active.
 * - Night and recovery steps never include an active cleanser; acid and
 *   benzoyl peroxide cleansers are morning-only.
 * - Pregnancy removes retinoids.
 * - A "red" or "tight" skin check-in turns that night and the next two into
 *   recovery nights; earlier nights stay as they were. If that night's active
 *   was already used, the caller dates the check-in the next day.
 * - Products of the same kind (two retinoids, say) take turns in that kind's
 *   nights; they never add a night.
 * - Each night is planned from the shelf as it was on that date (`PlanDates`),
 *   so changing the shelf never rewrites past nights.
 * - "As needed", "not scheduled" and retired products are never scheduled; anything left out
 *   gets a note saying why.
 *
 * Dates are local calendar days (construct them with `new Date(y, m, d)`).
 */
import { isoDay } from '../lib/days.js'
import { isIrritated } from '../lib/feeling.js'


/** Every allowed value, for checking data from outside. */
export const STEPS = ['cleanse', 'treat', 'moisturise', 'protect', 'other'] as const
export const ACTIVES = ['retinoid', 'aha', 'bha', 'vitamin_c', 'benzoyl_peroxide'] as const
export const USAGES = ['auto', 'morning', 'night', 'as_needed', 'not_scheduled'] as const

export type Step = (typeof STEPS)[number]
export type ActiveClass = (typeof ACTIVES)[number]
/** When an item has been part of the plan. Days are YYYY-MM-DD. */
export type PlanDates = {
  /** First day `usage` applies; null means always. */
  startedOn: string | null
  /** First day it's no longer planned. */
  retiredOn: string | null
  /** How it was used before `startedOn`, so a change never rewrites past nights. */
  earlier: EarlierUse[]
}
export type EarlierUse = { from: string | null; until: string; usage: Usage }

export type Usage = (typeof USAGES)[number]
export type NightActiveClass = 'retinoid' | 'aha' | 'bha'

export type ShelfItem = {
  id: string
  name: string
  step: Step
  activeClass: ActiveClass | null
  usage: Usage
  inUse?: boolean
} & Partial<PlanDates>

type NightActive = ShelfItem & { activeClass: NightActiveClass }

export type Profile = { pregnant: boolean }

export type SkinCheckin = { day: Date; feeling: 'tight' | 'red' | 'breakout' | 'fine' }

export type Night = {
  date: Date
  kind: 'active' | 'recovery'
  active: ShelfItem | null
  steps: ShelfItem[]
  /** Plain-language reason shown in the Why card. */
  reason: string
}

export type WeekPlan = {
  morning: ShelfItem[]
  nights: Night[]
  /** Plan-wide messages, e.g. why a product was left out. */
  notes: string[]
}

export type PlanInput = {
  profile: Profile
  shelf: ShelfItem[]
  weekStart: Date
  /** The day whose products make the morning routine and notes; the week's first day by default. */
  today?: Date
  skinCheckins?: SkinCheckin[]
}

export const MAX_ACTIVE_NIGHTS = 2
/** How many nights stay recovery after irritated skin, counting the pause's first night. */
export const IRRITATION_PAUSE_NIGHTS = 3

export const NIGHT_ACTIVES: NightActiveClass[] = ['retinoid', 'bha', 'aha']
export const MORNING_ACTIVES: ActiveClass[] = ['vitamin_c', 'benzoyl_peroxide']
/** Night indices (0 = first day of the week) for each number of active nights; each is followed by a recovery night. */
const ACTIVE_SLOTS: Record<number, number[]> = { 1: [1], 2: [1, 4], 3: [0, 2, 4] }

const STEP_ORDER: Step[] = ['cleanse', 'treat', 'other', 'moisturise', 'protect']
const byStep = (a: ShelfItem, b: ShelfItem) => STEP_ORDER.indexOf(a.step) - STEP_ORDER.indexOf(b.step)
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
const LABELS: Record<NightActiveClass, string> = {
  retinoid: 'Retinoid',
  aha: 'Exfoliating acid (AHA)',
  bha: 'Exfoliating acid (BHA)',
}

/**
 * The active the plan works around. Vitamin C doesn't need its own slot in a
 * moisturiser or sunscreen, so those count as plain ones.
 */
export const plannedActive = (i: Pick<ShelfItem, 'activeClass' | 'step'>): ActiveClass | null =>
  i.activeClass === 'vitamin_c' && (i.step === 'moisturise' || i.step === 'protect') ? null : i.activeClass

/** The first product for an everyday step that has no strong active to plan around. */
const plainProduct = (items: ShelfItem[], step: Step) => items.find((i) => i.step === step && !plannedActive(i))

/** Leave-on night actives; acid cleansers are washed off, so they never count. */
export const isNightActive = <T extends Pick<ShelfItem, 'activeClass' | 'step'>>(i: T): i is T & { activeClass: NightActiveClass } =>
  !!i.activeClass && (NIGHT_ACTIVES as ActiveClass[]).includes(i.activeClass) && i.step !== 'cleanse'

/** How the item was (or will be) used on a day; null when it's off the shelf. */
function usageOn(i: ShelfItem, day: string): Usage | null {
  const before = i.earlier?.find((e) => (!e.from || e.from <= day) && day < e.until)
  if (before) return before.usage
  const inUse = (!i.startedOn || i.startedOn <= day) && (i.retiredOn ? day < i.retiredOn : i.inUse !== false)
  return inUse ? i.usage : null
}

/** Dates for an item used in a new way from `from` (YYYY-MM-DD): how it was used until then moves into its history. */
export function newSpell(current: Pick<ShelfItem, 'usage' | 'inUse'> & Partial<PlanDates>, from: string): PlanDates {
  const startedOn = current.startedOn ?? null
  const until = current.inUse !== false ? from : current.retiredOn
  const last = until && (!startedOn || startedOn < until) ? [{ from: startedOn, until, usage: current.usage }] : []
  return { startedOn: from, retiredOn: null, earlier: [...(current.earlier ?? []), ...last] }
}

/** The items in the plan on a day, each with that day's usage. */
const plannedOn = (shelf: ShelfItem[], date: Date): ShelfItem[] =>
  shelf.flatMap((i) => {
    const usage = usageOn(i, isoDay(date))
    return usage && isScheduled({ usage }) ? [{ ...i, usage }] : []
  })

/** Does this item join the routine on its own? */
export const isScheduled = (i: Pick<ShelfItem, 'usage'>) => i.usage !== 'as_needed' && i.usage !== 'not_scheduled'

/** Weeks counted from a fixed Monday, so turns carry on across New Year. */
const weekNumber = (weekStart: Date) => Math.floor((dayNumber(weekStart) + 3) / 7)

/** Night actives grouped by kind, in rotation order; each group keeps shelf order. */
const nightActiveKinds = (items: ShelfItem[], pregnant: boolean): NightActive[][] =>
  NIGHT_ACTIVES.filter((cls) => !(pregnant && cls === 'retinoid'))
    .map((cls) => items.filter(isNightActive).filter((i) => i.activeClass === cls && i.usage !== 'morning'))
    .filter((group) => group.length > 0)

/**
 * The active for this week's `turn`-th active night. Kinds alternate within the
 * week; products of one kind take turns, carrying on from week to week.
 */
function activeFor(kinds: NightActive[][], turn: number, week: number): NightActive {
  const kind = turn % kinds.length
  const group = kinds[kind]
  const nightsPerWeek = Math.ceil((MAX_ACTIVE_NIGHTS - kind) / kinds.length)
  const turnOfKind = Math.floor(turn / kinds.length)
  return group[(week * nightsPerWeek + turnOfKind) % group.length]
}

export function planWeek({ profile, shelf, weekStart, today = weekStart, skinCheckins = [] }: PlanInput): WeekPlan {
  const notes: string[] = []
  const usable = plannedOn(shelf, today)

  for (const i of usable.filter((a) => isNightActive(a) && a.usage === 'morning')) {
    notes.push(`${i.name} is set to mornings, but it belongs at night, so it isn’t scheduled. Change it to night or automatic to use it.`)
  }
  if (profile.pregnant && usable.some((i) => isNightActive(i) && i.activeClass === 'retinoid' && i.usage !== 'morning')) {
    notes.push('Retinoids are left out while you’re pregnant. Check with your doctor before using them again.')
  }

  const morning = buildMorning(usable, notes)

  if (!plainProduct(usable, 'cleanse') && usable.some((i) => i.step === 'cleanse')) {
    notes.push('Your cleanser has an active in it, so it’s kept to mornings. Add a gentle cleanser for nights.')
  }

  const pauses = irritationPauses(skinCheckins)
  const week = weekNumber(weekStart)

  let activeCount = 0
  let lastWasSlot = false
  const nights: Night[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i)
    const items = plannedOn(shelf, date)
    const kinds = nightActiveKinds(items, profile.pregnant)
    const baseNight = [
      plainProduct(items, 'cleanse'),
      ...items.filter((p) => p.step === 'treat' && !p.activeClass && p.usage === 'night'),
      plainProduct(items, 'moisturise'),
    ].filter((p): p is ShelfItem => !!p)
    const paused = pauses.some((from) => from <= dayNumber(date) && dayNumber(date) < from + IRRITATION_PAUSE_NIGHTS)
    const isSlot = kinds.length > 0 && ACTIVE_SLOTS[MAX_ACTIVE_NIGHTS].includes(i)
    const afterSlot = lastWasSlot
    lastWasSlot = isSlot
    if (isSlot && !paused) {
      const active = activeFor(kinds, activeCount++, week)
      return {
        date,
        kind: 'active',
        active,
        steps: [...baseNight, active].sort(byStep),
        reason: `${LABELS[active.activeClass]} night. Apply it to clean, dry skin, then moisturise. Tomorrow is a recovery night so your skin can settle.`,
      }
    }
    const reason = paused
      ? 'Recovery night: your skin needs a break after feeling irritated, so tonight is just cleanser and moisturiser.'
      : afterSlot
        ? 'Recovery night after last night’s active. Cleanser and moisturiser help your barrier rebuild.'
        : !kinds.length
          ? 'Gentle night: cleanser and moisturiser keep your skin barrier healthy.'
          : 'Recovery night. Keeping it simple between active nights gives your skin time to adjust.'
    return { date, kind: 'recovery', active: null, steps: baseNight, reason }
  })

  return { morning, nights, notes }
}

/** Morning: cleanse, gentle serums plus at most one active (vitamin C first), moisturise, protect. */
function buildMorning(usable: ShelfItem[], notes: string[]): ShelfItem[] {
  const treats = usable.filter((i) => i.step === 'treat' && i.usage !== 'night')
  const gentle = treats.filter((i) => !i.activeClass)
  const actives = MORNING_ACTIVES.flatMap((cls) => treats.filter((i) => i.activeClass === cls))
  const [morningActive, ...extra] = actives
  for (const i of extra) {
    notes.push(`${i.name} isn’t in your morning routine, so it doesn’t clash with ${morningActive.name}. Use it as a spot treatment, or swap them.`)
  }
  for (const i of usable.filter((x) => x.usage === 'night' && MORNING_ACTIVES.some((cls) => cls === plannedActive(x)))) {
    notes.push(`${i.name} works best in the morning, so it isn’t scheduled at night. Change it to morning or automatic to use it.`)
  }
  const cleanser = plainProduct(usable, 'cleanse') ?? usable.find((i) => i.step === 'cleanse')
  return [cleanser, ...gentle, morningActive, plainProduct(usable, 'moisturise'), plainProduct(usable, 'protect')]
    .filter((i): i is ShelfItem => !!i)
    .sort(byStep)
}

/** The first days (as day numbers) of the recovery nights that irritated skin asked for. */
const irritationPauses = (checkins: SkinCheckin[]) =>
  checkins.filter((c) => isIrritated(c.feeling)).map((c) => dayNumber(c.day))
