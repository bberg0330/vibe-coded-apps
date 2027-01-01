import { isIrritated } from './feeling'
import { IRRITATION_PAUSE_NIGHTS } from '../engine/week'
import type { ActiveClass, ShelfItem, Step } from '../engine/week'
import { routineAt, type Reminders, type Routine } from './mode'
import { addDays, DAY_NAMES, daysBetween, parseDay, weekdayName } from './days'
import { ACTIVE_LABEL } from './shelf'

/** One night as `GET /api/week` returns it; `activeDone` says its active was ticked. */
export type WeekNight = { date: string; kind: 'active' | 'recovery'; active: ShelfItem | null; steps: ShelfItem[]; reason: string; activeDone: boolean }
export type Check = { routine: Routine; shelfItemId: string }
export type Feeling = 'tight' | 'red' | 'breakout' | 'fine'

/** `GET /api/week`. */
export type Week = {
  today: string
  weekStart: string
  reminders: Reminders
  morning: ShelfItem[]
  nights: WeekNight[]
  /** The seven nights from today (they may run into next week). */
  ahead: WeekNight[]
  notes: string[]
  checked: Check[]
  checkedYesterday: Check[]
  /** Last night in full (it may sit in the previous week), plus whether its active was ticked. */
  lastNight: WeekNight & { activeName: string | null }
  checkinToday: Feeling | null
  /** The last night an irritated check-in made recovery, even if it has passed (it still moves later turns). */
  pausedThrough: string | null
  /** The first night a change to the night actives applies: tonight, or tomorrow once tonight's is ticked. */
  changesOn: string
  /** A skin check-in has made nights recovery through `through`; `canUndo` while that check-in is today's. */
  recovery: { through: string; canUndo: boolean } | null
  shelfHasNightActives: boolean
}

/** A routine for one day: its steps, which are ticked, and the Why card text. */
export type RoutineView = {
  routine: Routine
  /** The calendar day the ticks are saved against (YYYY-MM-DD). */
  day: string
  title: string
  steps: ShelfItem[]
  done: Set<string>
  why: { title: string; body: string } | null
}

const STEP_WORD: Record<Step, string> = { cleanse: 'Cleanse', treat: 'Treat', moisturise: 'Moisturise', protect: 'Protect', other: 'Treat' }

const indexIn = (week: Week, day: string) => daysBetween(week.weekStart, day)

/** "WEDNESDAY 15 · MORNING" */
export const dateLabel = (day: string, routine: Routine) => {
  const d = parseDay(day)
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} · ${routine === 'morning' ? 'Morning' : 'Night'}`.toUpperCase()
}

/** "this morning" / "tonight" */
export const routineWhen = (routine: Routine) => (routine === 'morning' ? 'this morning' : 'tonight')
/** "Morning" / "Night" */
export const routineName = (routine: Routine) => (routine === 'morning' ? 'Morning' : 'Night')

/** "STEP 2 · TREAT" */
export const stepLabel = (index: number, step: Step) => `Step ${index + 1} · ${STEP_WORD[step]}`.toUpperCase()

/** "3 steps · about 3 minutes": a minute a step, plus one for a leave-on active. */
export function stepsSummary(steps: ShelfItem[]) {
  const minutes = steps.length + (steps.some((s) => s.activeClass && s.step !== 'cleanse') ? 1 : 0)
  return `${steps.length === 1 ? '1 step' : `${steps.length} steps`} · about ${minutes === 1 ? '1 minute' : `${minutes} minutes`}`
}

function morningWhy(steps: ShelfItem[]) {
  if (steps.some((s) => s.activeClass === 'vitamin_c')) return 'Vitamin C goes on before sunscreen, so the two work together through the day.'
  if (steps.some((s) => s.activeClass === 'benzoyl_peroxide')) return 'Your spot treatment goes on in the morning, away from your night actives.'
  return 'Cleanse, moisturise and protect: a short routine that keeps skin comfortable all day.'
}

/**
 * Which routine Today opens on at `now`, and the day it belongs to. After
 * midnight the night routine still belongs to the evening before.
 */
export function currentRoutine(week: Week, now: Date): { routine: Routine; day: string } {
  const routine = routineAt(now, week.reminders)
  const afterMidnight = routine === 'night' && now.getHours() * 60 + now.getMinutes() < week.reminders.evening - 120
  return { routine, day: afterMidnight ? addDays(week.today, -1) : week.today }
}

/** The steps of one routine on one day, or null if the plan doesn't cover that day. */
export function routineView(week: Week, routine: Routine, day: string): RoutineView | null {
  const checks = day === week.today ? week.checked : day === addDays(week.today, -1) ? week.checkedYesterday : []
  const done = new Set(checks.filter((c) => c.routine === routine).map((c) => c.shelfItemId))
  if (routine === 'morning') {
    return { routine, day, title: 'Good morning', steps: week.morning, done, why: week.morning.length ? { title: 'Why this morning', body: morningWhy(week.morning) } : null }
  }
  const i = indexIn(week, day)
  const night = i >= 0 ? week.nights[i] : day === week.lastNight.date ? week.lastNight : undefined
  if (!night) return null
  const title = night.active?.activeClass ? `${night.active.activeClass === 'retinoid' ? 'Retinoid' : 'Exfoliating'} night` : 'Recovery night'
  return { routine, day, title, steps: night.steps, done, why: night.steps.length ? { title: 'Why tonight', body: night.reason } : null }
}

/** True when every step is ticked (and there is at least one). */
export const allDone = (v: RoutineView) => v.steps.length > 0 && v.steps.every((s) => v.done.has(s.id))

/** Ask "How's your skin?" the morning after an active night that was used, once, unless skin is already resting. */
export const askCheckin = (week: Week) => !week.recovery && week.lastNight.kind === 'active' && week.lastNight.activeDone && week.checkinToday === null

/** Last night was an active night and its active wasn't ticked; skin that is resting has nothing to catch up on. */
export const missedLastNight = (week: Week) => !week.recovery && week.lastNight.kind === 'active' && !week.lastNight.activeDone

/** "Thanks. Recovery nights through Friday." Recovery starts on `from`, the next open night (`week.changesOn`). */
export function checkinThanks(feeling: Feeling, from: string) {
  if (!isIrritated(feeling)) return 'Thanks.'
  return `Thanks. Recovery nights through ${weekdayName(addDays(from, IRRITATION_PAUSE_NIGHTS - 1))}.`
}

/** The Why sheet for one step: what it does, why it's in this routine, how to apply, and any caution. */
export function stepWhy(item: ShelfItem, routine: Routine) {
  const when = routineWhen(routine)
  const a: ActiveClass | null = item.activeClass
  const name = a ? ACTIVE_LABEL[a] : null
  const what: Record<string, string> = {
    retinoid: 'A retinoid helps skin look smoother and more even.',
    aha: 'An exfoliating acid lifts dull surface skin so it looks brighter.',
    bha: 'An exfoliating acid that works inside pores, for skin that looks clearer.',
    vitamin_c: 'An antioxidant that helps skin look brighter and more even.',
    benzoyl_peroxide: 'A spot treatment for skin prone to breakouts.',
    cleanse: 'Washes off sunscreen, oil and the day, without stripping skin.',
    moisturise: 'Locks in water so skin feels soft and comfortable.',
    protect: 'Shields skin from the sun’s UV through the day.',
    treat: 'A treatment step you chose for your routine.',
    other: 'A treatment step you chose for your routine.',
  }
  const why: Record<string, string> = {
    retinoid: 'Retinoids break down in sunlight, so they belong at night. Riseset keeps them apart from acids and follows each one with a recovery night.',
    aha: 'Acids make skin more sensitive to the sun, so they go on at night, never on the same night as a retinoid.',
    bha: 'Acids make skin more sensitive to the sun, so they go on at night, never on the same night as a retinoid.',
    vitamin_c: 'It works best in the morning, under sunscreen.',
    benzoyl_peroxide: 'It can clash with retinoids, so Riseset keeps it to mornings.',
  }
  const how: Record<string, string> = {
    retinoid: 'A pea-sized amount on dry skin, avoiding eyes and lips. Wait a minute, then moisturise.',
    aha: 'A thin layer on dry skin, avoiding eyes. Skip it if your skin stings.',
    bha: 'A thin layer on dry skin, avoiding eyes. Skip it if your skin stings.',
    vitamin_c: 'A few drops on clean skin, then moisturiser and sunscreen.',
    benzoyl_peroxide: 'A thin layer on the areas that need it. It can bleach fabric.',
    cleanse: 'Massage onto damp skin for 30 seconds, then rinse with lukewarm water.',
    moisturise: 'Press a small amount into slightly damp skin.',
    protect: 'Two finger-lengths for face and neck, as the last step. Reapply if you’re outside.',
  }
  const caution = a === 'retinoid' ? 'Not for use during pregnancy. Wear SPF every morning while using retinoids.'
    : a === 'aha' || a === 'bha' ? 'Wear SPF every morning while using acids.'
    : null
  return {
    what: what[a ?? item.step],
    why: name && why[a!] ? why[a!] : `It’s part of your ${routine} routine ${when}.`,
    how: how[a ?? item.step] ?? 'Use as the label says.',
    caution,
  }
}
