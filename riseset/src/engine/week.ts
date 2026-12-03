/**
 * Riseset's routine engine: turns a user's shelf into a week of morning and
 * night routines. Pure and deterministic, so every safety rule is tested.
 *
 * Rules (see riseset/CLAUDE.md "Safety"):
 * - At most 2 active nights a week to start, never two actives on one night,
 *   and a recovery night after every active night.
 * - Retinoids and exfoliating acids are night-only; at most one morning
 *   active (vitamin C first, else benzoyl peroxide).
 * - Night and recovery steps never include an active cleanser; acid and
 *   benzoyl peroxide cleansers are morning-only.
 * - Pregnancy removes retinoids.
 * - A "red" or "tight" skin check-in turns that night and the next two into
 *   recovery nights.
 * - "As needed" and retired products are never scheduled; anything left out
 *   gets a note saying why.
 *
 * Dates are local calendar days (construct them with `new Date(y, m, d)`).
 */

export type Step = 'cleanse' | 'treat' | 'moisturise' | 'protect' | 'other'
export type ActiveClass = 'retinoid' | 'aha' | 'bha' | 'vitamin_c' | 'benzoyl_peroxide'
export type Usage = 'auto' | 'morning' | 'night' | 'as_needed'
type NightActiveClass = 'retinoid' | 'aha' | 'bha'

export type ShelfItem = {
  id: string
  name: string
  step: Step
  activeClass: ActiveClass | null
  usage: Usage
  inUse?: boolean
}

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
  skinCheckins?: SkinCheckin[]
}

export const MAX_ACTIVE_NIGHTS = 2
/** How many nights (including the check-in day) stay recovery after irritated skin. */
export const IRRITATION_PAUSE_NIGHTS = 3

const NIGHT_ACTIVES: NightActiveClass[] = ['retinoid', 'bha', 'aha']
const MORNING_ACTIVES: ActiveClass[] = ['vitamin_c', 'benzoyl_peroxide']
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

/** The first product for an everyday step that has no strong active in it. */
const plainProduct = (items: ShelfItem[], step: Step) => items.find((i) => i.step === step && !i.activeClass)

/** Leave-on night actives; acid cleansers are washed off, so they never count. */
const isNightActive = (i: ShelfItem): i is NightActive =>
  !!i.activeClass && (NIGHT_ACTIVES as ActiveClass[]).includes(i.activeClass) && i.step !== 'cleanse'

export function planWeek({ profile, shelf, weekStart, skinCheckins = [] }: PlanInput): WeekPlan {
  const notes: string[] = []
  const usable = shelf.filter((i) => i.inUse !== false && i.usage !== 'as_needed')

  let nightActives = usable.filter(isNightActive)
  for (const i of nightActives.filter((a) => a.usage === 'morning')) {
    notes.push(`${i.name} is set to mornings, but it belongs at night, so it isn’t scheduled. Change it to night or automatic to use it.`)
  }
  nightActives = nightActives.filter((a) => a.usage !== 'morning')
  if (profile.pregnant && nightActives.some((i) => i.activeClass === 'retinoid')) {
    nightActives = nightActives.filter((i) => i.activeClass !== 'retinoid')
    notes.push('Retinoids are left out while you’re pregnant. Check with your doctor before using them again.')
  }
  const rotation = NIGHT_ACTIVES.map((cls) => nightActives.find((i) => i.activeClass === cls)).filter(
    (i): i is NightActive => !!i,
  )

  const morning = buildMorning(usable, notes)

  const nightCleanser = plainProduct(usable, 'cleanse')
  if (!nightCleanser && usable.some((i) => i.step === 'cleanse')) {
    notes.push('Your cleanser has an active in it, so it’s kept to mornings. Add a gentle cleanser for nights.')
  }
  const nightExtras = usable.filter((i) => i.step === 'treat' && !i.activeClass && i.usage === 'night')
  const baseNight = [nightCleanser, ...nightExtras, plainProduct(usable, 'moisturise')].filter(
    (i): i is ShelfItem => !!i,
  )

  const pausedUntil = irritationPauseEnd(skinCheckins)
  const slots = rotation.length ? ACTIVE_SLOTS[MAX_ACTIVE_NIGHTS] : []

  let activeCount = 0
  const nights: Night[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i)
    const paused = pausedUntil !== null && dayNumber(date) <= pausedUntil
    if (slots.includes(i) && !paused) {
      const active = rotation[activeCount++ % rotation.length]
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
      : !slots.length
        ? 'Gentle night: cleanser and moisturiser keep your skin barrier healthy.'
        : i > 0 && slots.includes(i - 1)
          ? 'Recovery night after last night’s active. Cleanser and moisturiser help your barrier rebuild.'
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
  for (const i of usable.filter((x) => x.usage === 'night' && x.activeClass && MORNING_ACTIVES.includes(x.activeClass))) {
    notes.push(`${i.name} works best in the morning, so it isn’t scheduled at night. Change it to morning or automatic to use it.`)
  }
  const cleanser = plainProduct(usable, 'cleanse') ?? usable.find((i) => i.step === 'cleanse')
  return [cleanser, ...gentle, morningActive, plainProduct(usable, 'moisturise'), plainProduct(usable, 'protect')]
    .filter((i): i is ShelfItem => !!i)
    .sort(byStep)
}

/** Last day number of the irritation pause, or null when skin is calm. */
function irritationPauseEnd(checkins: SkinCheckin[]): number | null {
  const irritated = checkins.filter((c) => c.feeling === 'red' || c.feeling === 'tight')
  if (!irritated.length) return null
  return Math.max(...irritated.map((c) => dayNumber(c.day))) + IRRITATION_PAUSE_NIGHTS - 1
}
