import { CHECKIN_KINDS, FEEDBACK_MAX, FEEDBACK_TOPICS, WOULD_MISS, type WouldMiss } from '../../src/lib/feedback.js'
import { isIrritated } from '../../src/lib/feeling.js'
import { IRRITATION_PAUSE_NIGHTS, isNightActive, newSpell, planWeek, type ActiveClass, type ShelfItem, type Step, type Usage } from '../../src/engine/week.js'
import { addDays, isoDay, parseDay, weekdayIndex } from '../../src/lib/days.js'
import { isLastNightStill } from '../../src/lib/mode.js'
import { BRAND_MAX, NAME_MAX } from './store.js'
import type { Feeling, FeedbackContext, NewShelfItem, Profile, RisesetStore, ShelfPatch, ShelfRow } from './store.js'

/** What every handler returns; the route file writes it out. */
export type Result = { status: number; body: unknown }

const ok = (body: unknown): Result => ({ status: 200, body })
const bad = (error: string): Result => ({ status: 400, body: { error } })
const notFound = (error: string): Result => ({ status: 404, body: { error } })

const STEPS: Step[] = ['cleanse', 'treat', 'moisturise', 'protect', 'other']
const ACTIVES: ActiveClass[] = ['retinoid', 'aha', 'bha', 'vitamin_c', 'benzoyl_peroxide']
const USAGES: Usage[] = ['auto', 'morning', 'night', 'as_needed', 'not_scheduled']
const SKIN_TYPES = ['dry', 'normal', 'combination', 'oily', 'changes'] as const
const CONCERNS = ['breakouts', 'texture', 'dark_spots', 'redness', 'dryness', 'oiliness', 'fine_lines', 'pores']
const FEELINGS: Feeling[] = ['tight', 'red', 'breakout', 'fine']
const DATE = /^\d{4}-\d{2}-\d{2}$/

export const DEFAULT_PROFILE: Profile = {
  skinType: null,
  concerns: [],
  sensitive: false,
  pregnant: false,
  morningReminder: 450,
  eveningReminder: 1290,
  themePreference: 'sun',
  timeZone: 'UTC',
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
const minute = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1440
const validTimeZone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Today's calendar date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** The wall clock in a time zone, as a local `Date` with the same day, hour and minute. */
function clockIn(timeZone: string, now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value)
  const day = parseDay(todayIn(timeZone, now))
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), get('hour'), get('minute'))
}

/** `GET /api/me`: profile (or defaults), shelf, and the week check-ins (start day in the user's time zone, and which are answered). */
export async function getMe(store: RisesetStore, userId: string): Promise<Result> {
  const [profile, shelf, status] = await Promise.all([store.getProfile(userId), store.listShelf(userId), store.checkinStatus(userId)])
  const checkins = profile && status.createdAt
    ? { startedOn: todayIn(profile.timeZone, new Date(status.createdAt)), answered: status.answered }
    : null
  return ok({ profile: profile ?? DEFAULT_PROFILE, onboarded: profile !== null, shelf, checkins })
}

/** `PUT /api/me`: validates and saves quiz answers and settings. */
export async function putProfile(store: RisesetStore, userId: string, input: unknown): Promise<Result> {
  if (!isObject(input)) return bad('Send the profile as a JSON object.')
  const p: Partial<Profile> = {}
  if ('skinType' in input) {
    if (input.skinType !== null && !oneOf(SKIN_TYPES, input.skinType)) return bad('Unknown skin type.')
    p.skinType = input.skinType as Profile['skinType']
  }
  if ('concerns' in input) {
    if (!Array.isArray(input.concerns) || !input.concerns.every((c) => oneOf(CONCERNS, c))) return bad('Unknown concern.')
    p.concerns = [...new Set(input.concerns as string[])]
  }
  for (const key of ['sensitive', 'pregnant'] as const) {
    if (key in input) {
      if (typeof input[key] !== 'boolean') return bad(`${key} must be true or false.`)
      p[key] = input[key] as boolean
    }
  }
  for (const key of ['morningReminder', 'eveningReminder'] as const) {
    if (key in input) {
      if (!minute(input[key])) return bad(`${key} must be minutes after midnight (0–1439).`)
      p[key] = input[key] as number
    }
  }
  if ('themePreference' in input) {
    if (!oneOf(['sun', 'morning', 'night'] as const, input.themePreference)) return bad('Unknown theme.')
    p.themePreference = input.themePreference
  }
  if ('timeZone' in input) {
    if (!validTimeZone(input.timeZone)) return bad('Unknown time zone.')
    p.timeZone = input.timeZone
  }
  if (!Object.keys(p).length) return bad('Nothing to change.')
  return ok({ profile: await store.updateProfile(userId, p) })
}

/** `GET /api/products?q=`: catalogue search, at least 2 characters. */
export async function searchProducts(store: RisesetStore, q: unknown): Promise<Result> {
  const query = typeof q === 'string' ? q.trim().slice(0, 80) : ''
  if (query.length < 2) return ok({ products: [] })
  return ok({ products: await store.searchProducts(query, 20) })
}

/**
 * The first night a change to night actives can take effect: tonight, or
 * tomorrow once tonight's active is ticked.
 */
async function nextOpenNight(store: RisesetStore, userId: string, shelf: ShelfRow[], today: string): Promise<string> {
  return openNight(await store.stepChecksBetween(userId, today, today), shelf, today)
}

/** That night, or the next once one of its night actives is ticked. */
function openNight(checks: { day: string; routine: string; shelfItemId: string }[], shelf: ShelfRow[], day: string): string {
  const used = checks.some((c) => c.day === day && c.routine === 'night' && shelf.some((s) => s.id === c.shelfItemId && isNightActive(s)))
  return used ? addDays(day, 1) : day
}

/** Today in the user's time zone, plus their shelf: what every shelf change needs. */
async function shelfToday(store: RisesetStore, userId: string, now: Date) {
  const [profile, shelf] = await Promise.all([store.getProfile(userId), store.listShelf(userId)])
  return { shelf, today: todayIn((profile ?? DEFAULT_PROFILE).timeZone, now) }
}

/** What decides whether two products compete for the same nights. */
type Kind = Pick<ShelfRow, 'activeClass' | 'step'>

/** The ids in `retire`, or an error: each must be another in-use product of the same kind of night active. */
function retireIds(input: unknown, shelf: ShelfRow[], item: Kind & { id?: string }): string[] | Result {
  if (input === undefined) return []
  if (!Array.isArray(input) || !input.every((id) => typeof id === 'string')) return bad('retire must be a list of item ids.')
  const ids = [...new Set(input as string[])]
  const others = ids.map((id) => shelf.find((s) => s.id === id))
  if (others.some((o) => !o)) return notFound('That item isn’t on your shelf.')
  const sameKind = (o: ShelfRow) => o.id !== item.id && o.inUse && isNightActive(o) && o.activeClass === item.activeClass
  if (ids.length && !(isNightActive(item) && others.every((o) => sameKind(o!)))) return bad('You can only swap products of the same kind.')
  return ids
}

/** `POST /api/shelf`: add a catalogue product or a product by name, retiring any it replaces. */
export async function addToShelf(store: RisesetStore, userId: string, input: unknown, now: Date): Promise<Result> {
  if (!isObject(input)) return bad('Send the product as a JSON object.')
  if ('usage' in input && !oneOf(USAGES, input.usage)) return bad('Unknown usage.')
  let item: NewShelfItem & { usage: Usage }
  let kind: Kind
  if (typeof input.productId === 'string') {
    const product = await store.getProduct(input.productId)
    if (!product) return notFound('That product isn’t in the catalogue.')
    item = { productId: product.id, usage: (input.usage as Usage) ?? product.defaultUsage }
    kind = product
  } else if (isObject(input.custom)) {
    const c = input.custom
    const name = typeof c.name === 'string' ? c.name.trim() : ''
    if (!name || name.length > NAME_MAX) return bad('Give the product a name (up to 120 characters).')
    if (!oneOf(STEPS, c.step)) return bad('Say which step it is: cleanse, treat, moisturise, protect or other.')
    const activeClass = c.activeClass ?? null
    if (activeClass !== null && !oneOf(ACTIVES, activeClass)) return bad('Unknown active ingredient type.')
    const brand = typeof c.brand === 'string' && c.brand.trim() ? c.brand.trim().slice(0, BRAND_MAX) : undefined
    item = { custom: { name, brand, step: c.step, activeClass }, usage: (input.usage as Usage) ?? 'auto' }
    kind = { activeClass, step: c.step }
  } else {
    return bad('Send either productId or custom.')
  }
  const { shelf, today } = await shelfToday(store, userId, now)
  const ids = retireIds(input.retire, shelf, kind)
  if (!Array.isArray(ids)) return ids
  const startedOn = isNightActive(kind) ? await nextOpenNight(store, userId, shelf, today) : today
  const saved = await store.addShelfItem(userId, { ...item, startedOn }, ids.length ? { ids, on: startedOn } : undefined)
  return { status: 201, body: { item: saved } }
}

/** How far back the app ever shows a night; older spells are dropped. */
const HISTORY_DAYS = 14

/** `PATCH /api/shelf?id=`: change usage, or retire / restore an item, retiring any it replaces. */
export async function updateShelf(store: RisesetStore, userId: string, itemId: unknown, input: unknown, now: Date): Promise<Result> {
  if (typeof itemId !== 'string' || !itemId) return bad('Missing item id.')
  if (!isObject(input)) return bad('Send the changes as a JSON object.')
  const patch: ShelfPatch = {}
  if ('usage' in input) {
    if (!oneOf(USAGES, input.usage)) return bad('Unknown usage.')
    patch.usage = input.usage
  }
  if ('inUse' in input) {
    if (typeof input.inUse !== 'boolean') return bad('inUse must be true or false.')
    patch.inUse = input.inUse
  }
  if (!Object.keys(patch).length) return bad('Nothing to change.')
  const { shelf, today } = await shelfToday(store, userId, now)
  const current = shelf.find((s) => s.id === itemId)
  if (!current) return notFound('That item isn’t on your shelf.')
  const ids = retireIds(input.retire, shelf, current)
  if (!Array.isArray(ids)) return ids
  if (ids.length && !(patch.inUse ?? current.inUse)) return bad('A retired product can’t replace another one.')

  const changesOn = isNightActive(current) ? await nextOpenNight(store, userId, shelf, today) : today
  const nowInUse = patch.inUse ?? current.inUse
  if (!nowInUse && patch.usage !== undefined) return bad('Bring the product back before changing when you use it.')
  if (!nowInUse && current.inUse) patch.retiredOn = changesOn
  const isNewSpell = nowInUse && (!current.inUse || (patch.usage !== undefined && patch.usage !== current.usage))
  if (isNewSpell) {
    const spell = newSpell(current, changesOn)
    Object.assign(patch, { ...spell, earlier: spell.earlier.filter((e) => e.until > addDays(today, -HISTORY_DAYS)) })
  }
  const item = await store.updateShelfItem(userId, itemId, patch, ids.length ? { ids, on: changesOn } : undefined)
  return item ? ok({ item }) : notFound('That item isn’t on your shelf.')
}

/**
 * `GET /api/week`: this week's plan from Monday in the user's time zone, with
 * which nights' actives were used, today's and yesterday's ticks, the next
 * seven nights from today, and any recovery pause from a skin check-in.
 */
export async function getWeek(store: RisesetStore, userId: string, now: Date): Promise<Result> {
  const [profile, shelf] = await Promise.all([store.getProfile(userId), store.listShelf(userId)])
  const p = profile ?? DEFAULT_PROFILE
  const today = todayIn(p.timeZone, now)
  const weekday = weekdayIndex(parseDay(today))
  const weekStart = addDays(today, -weekday)
  const yesterday = addDays(today, -1)
  // Far enough back for any pause that reaches last night, with the ticks that decide when it began.
  const since = addDays(weekStart, -9)
  const [checkins, checks] = await Promise.all([
    store.recentSkinCheckins(userId, since),
    store.stepChecksBetween(userId, since, today),
  ])
  const items: ShelfItem[] = shelf.map((s) => ({
    id: s.id,
    name: s.brand ? `${s.brand} ${s.name}` : s.name,
    step: s.step,
    activeClass: s.activeClass,
    usage: s.usage,
    inUse: s.inUse,
    startedOn: s.startedOn,
    retiredOn: s.retiredOn,
    earlier: s.earlier,
  }))
  // Irritated skin rests from that night, or from the next one if that night's active was already used.
  const irritatedDays = checkins.filter((c) => isIrritated(c.feeling)).map((c) => c.day)
  const pauseStarts = irritatedDays.map((day) => openNight(checks, shelf, day)).sort()
  // After midnight the app still shows last night's routine as tonight's, so an unused active there rests too.
  const reminders = { morning: p.morningReminder, evening: p.eveningReminder }
  const lastNightOpen = isLastNightStill(clockIn(p.timeZone, now), reminders) && openNight(checks, shelf, yesterday) === yesterday
  if (lastNightOpen && irritatedDays.includes(today)) pauseStarts.unshift(yesterday)
  const skinCheckins = pauseStarts.map((day) => ({ day: parseDay(day), feeling: 'red' as const }))
  const planFrom = (start: string) =>
    planWeek({ profile: { pregnant: p.pregnant }, shelf: items, weekStart: parseDay(start), today: parseDay(today), skinCheckins })
  const plan = planFrom(weekStart)
  const nextWeek = planFrom(addDays(weekStart, 7))
  const ticksOn = (day: string) => checks.filter((c) => c.day === day).map(({ routine, shelfItemId }) => ({ routine, shelfItemId }))
  const activeDone = (n: { active: ShelfItem | null }, day: string) =>
    !!n.active && checks.some((c) => c.day === day && c.routine === 'night' && c.shelfItemId === n.active!.id)
  const withDate = <N extends { date: Date; active: ShelfItem | null }>(n: N) => {
    const date = isoDay(n.date)
    return { ...n, date, activeDone: activeDone(n, date) }
  }
  // Last night may sit in the previous week (on a Monday).
  const last = weekday === 0 ? planFrom(addDays(weekStart, -7)).nights[6] : plan.nights[weekday - 1]
  // Same rule as the engine: the last pause's first night plus the next ones stay recovery.
  const lastPauseStart = pauseStarts.at(-1)
  const through = lastPauseStart ? addDays(lastPauseStart, IRRITATION_PAUSE_NIGHTS - 1) : null
  // Several answers on one day: an irritated one wins, since it is the one that changed the plan.
  const todays = checkins.filter((c) => c.day === today).map((c) => c.feeling)
  const checkinToday = todays.find(isIrritated) ?? todays[0] ?? null
  return ok({
    today,
    weekStart,
    reminders,
    morning: plan.morning,
    nights: plan.nights.map(withDate),
    ahead: [...plan.nights, ...nextWeek.nights].slice(weekday, weekday + 7).map(withDate),
    notes: plan.notes,
    // Night actives on the shelf, scheduled or not (a pregnancy flag can leave a retinoid out).
    shelfHasNightActives: items.some((i) => i.inUse !== false && (i.activeClass === 'retinoid' || i.activeClass === 'aha' || i.activeClass === 'bha')),
    checked: ticksOn(today),
    checkedYesterday: ticksOn(yesterday),
    lastNight: { ...last, date: yesterday, activeName: last.active?.name ?? null, activeDone: activeDone(last, yesterday) },
    checkinToday,
    pauseStarts,
    changesOn: openNight(checks, shelf, today),
    recovery: through && through >= today
      ? { through, canUndo: checkinToday !== null && isIrritated(checkinToday) }
      : null,
  })
}

/** `POST /api/checks`: tick or untick a step for a day. */
export async function setCheck(store: RisesetStore, userId: string, input: unknown, now: Date): Promise<Result> {
  if (!isObject(input)) return bad('Send the check as a JSON object.')
  const { day, routine, shelfItemId, done } = input
  if (typeof day !== 'string' || !DATE.test(day)) return bad('day must be YYYY-MM-DD.')
  if (routine !== 'morning' && routine !== 'night') return bad('routine must be morning or night.')
  if (typeof shelfItemId !== 'string' || !shelfItemId) return bad('Missing shelfItemId.')
  if (typeof done !== 'boolean') return bad('done must be true or false.')
  const [profile, shelf] = await Promise.all([store.getProfile(userId), store.listShelf(userId)])
  const today = todayIn((profile ?? DEFAULT_PROFILE).timeZone, now)
  if (day > today || day < addDays(today, -6)) return bad('You can only tick steps from the last week.')
  const item = shelf.find((s) => s.id === shelfItemId)
  if (!item) return notFound('That item isn’t on your shelf.')
  if (!item.inUse && !(item.retiredOn && day < item.retiredOn) && done) return bad('That product is retired. Put it back in use first.')
  await store.setStepCheck(userId, { day, routine, shelfItemId, done })
  return ok({ day, routine, shelfItemId, done })
}

/** `POST /api/skin`: record how skin feels today; the week plan adapts. */
export async function addSkinCheckin(store: RisesetStore, userId: string, input: unknown, now: Date): Promise<Result> {
  if (!isObject(input) || !oneOf(FEELINGS, input.feeling)) return bad('feeling must be tight, red, breakout or fine.')
  const profile = (await store.getProfile(userId)) ?? DEFAULT_PROFILE
  const day = todayIn(profile.timeZone, now)
  await store.addSkinCheckin(userId, day, input.feeling)
  return { status: 201, body: { day, feeling: input.feeling } }
}

/** `DELETE /api/skin`: undo today's check-in (same day only); the week goes back to its plan. */
export async function deleteSkinCheckin(store: RisesetStore, userId: string, now: Date): Promise<Result> {
  const profile = (await store.getProfile(userId)) ?? DEFAULT_PROFILE
  const day = todayIn(profile.timeZone, now)
  const removed = await store.deleteSkinCheckins(userId, day)
  return removed ? ok({ day, undone: true }) : notFound('There’s no check-in from today to undo.')
}

/** Keeps only the known, non-personal context keys, clamped to short strings. */
function sanitizeFeedbackContext(input: unknown): FeedbackContext {
  if (!isObject(input)) return {}
  const text = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined)
  const context: FeedbackContext = {
    screen: text(input.screen, 20),
    version: text(input.version, 40),
    userAgent: text(input.userAgent, 300),
    mode: oneOf(['morning', 'night'] as const, input.mode) ? input.mode : undefined,
    standalone: typeof input.standalone === 'boolean' ? input.standalone : undefined,
  }
  return Object.fromEntries(Object.entries(context).filter(([, v]) => v !== undefined))
}

/** `POST /api/feedback`: a Send feedback note, or the week 1 / week 4 check-in. */
export async function addFeedback(store: RisesetStore, userId: string, input: unknown): Promise<Result> {
  if (!isObject(input)) return bad('Send feedback as a JSON object.')
  const kind = input.kind ?? 'note'
  if (!oneOf(['note', ...CHECKIN_KINDS] as const, kind)) return bad('Unknown feedback kind.')
  const text = typeof input.body === 'string' ? input.body.trim() : ''
  // Notes are capped by the Send feedback box; check-in comments keep the old 4,000-character trim.
  const body = kind === 'note' ? text : text.slice(0, 4000)
  const wouldMiss = input.wouldMiss ?? null
  const topic = input.topic ?? null
  if (kind === 'note') {
    if (!body) return bad('Write a note first.')
    if (body.length > FEEDBACK_MAX) return bad(`Keep it to ${FEEDBACK_MAX.toLocaleString('en')} characters.`)
    if (!oneOf(FEEDBACK_TOPICS, topic)) return bad('Pick what it’s about: broken, idea or other.')
    if (wouldMiss !== null) return bad('wouldMiss is only for check-ins.')
  } else {
    if (!oneOf(WOULD_MISS, wouldMiss)) return bad('Answer "Would you miss Riseset?" with very, somewhat or not.')
    if (topic !== null) return bad('topic is only for notes.')
  }
  const saved = await store.addFeedback(userId, {
    kind,
    body,
    wouldMiss: wouldMiss as WouldMiss | null,
    topic: kind === 'note' ? (topic as (typeof FEEDBACK_TOPICS)[number]) : null,
    context: sanitizeFeedbackContext(input.context),
  })
  return saved === 'duplicate' ? { status: 409, body: { error: 'You’ve already answered this check-in.' } } : { status: 201, body: { saved: true } }
}
