import { addFeedback, addSkinCheckin, addToShelf, deleteSkinCheckin, getMe, getWeek, putProfile, searchProducts, setCheck, todayIn, updateShelf } from './handlers'
import { fakeStore } from './fakeStore'
import { bearerToken } from './http'
import type { Product } from './store'

const product = (id: string, brand: string, name: string, step: Product['step'], activeClass: Product['activeClass'] = null, defaultUsage: Product['defaultUsage'] = 'auto'): Product => ({
  id, brand, name, step, activeClass, keyIngredients: [], defaultUsage,
})
const catalogue = [
  product('p-cleanser', 'CeraVe', 'Hydrating Facial Cleanser', 'cleanse'),
  product('p-cream', 'CeraVe', 'Moisturizing Cream', 'moisturise'),
  product('p-spf', 'La Roche-Posay', 'Anthelios SPF 60', 'protect'),
  product('p-retinal', 'Good Molecules', 'Retinal Serum', 'treat', 'retinoid'),
  product('p-crystal', 'Medik8', 'Crystal Retinal 6', 'treat', 'retinoid'),
  product('p-bha', 'Paula’s Choice', '2% BHA Liquid', 'treat', 'bha'),
  product('p-patch', 'Mighty Patch', 'Original Patch', 'treat', null, 'as_needed'),
]
const ME = 'user-1'
const OTHER = 'user-2'
// Wednesday 9 December 2026, 15:00 UTC (10am in New York)
const NOW = new Date('2026-12-09T15:00:00Z')

// The shelf was filled well before the week under test.
const SET_UP = new Date('2026-11-02T15:00:00Z')

async function setUp() {
  const fake = fakeStore(catalogue)
  await putProfile(fake.store, ME, { skinType: 'combination', timeZone: 'America/New_York' })
  for (const id of ['p-cleanser', 'p-cream', 'p-spf', 'p-retinal']) await addToShelf(fake.store, ME, { productId: id }, SET_UP)
  return fake
}

describe('profile', () => {
  it('returns defaults and onboarded: false before the quiz', async () => {
    const { store } = fakeStore()
    const res = await getMe(store, ME)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ onboarded: false, profile: { themePreference: 'sun', timeZone: 'UTC' }, shelf: [], checkins: null })
  })

  it('gives the check-in start day in the user’s time zone and which check-ins are answered', async () => {
    const { store, createdAt } = fakeStore()
    await putProfile(store, ME, { timeZone: 'America/Los_Angeles' })
    createdAt.set(ME, '2026-12-10T05:00:00Z') // 9pm on the 9th in Los Angeles
    await addFeedback(store, ME, { kind: 'week1', wouldMiss: 'very' })
    await addFeedback(store, ME, { body: 'A note', topic: 'idea' })
    expect((await getMe(store, ME)).body).toMatchObject({ checkins: { startedOn: '2026-12-09', answered: ['week1'] } })
  })

  it('saves valid answers and keeps fields that were not sent', async () => {
    const { store } = fakeStore()
    await putProfile(store, ME, { skinType: 'oily', concerns: ['breakouts', 'pores', 'pores'] })
    const res = await putProfile(store, ME, { pregnant: true })
    expect(res.body).toMatchObject({ profile: { skinType: 'oily', concerns: ['breakouts', 'pores'], pregnant: true } })
  })

  it.each([
    [{ skinType: 'shiny' }, /skin type/],
    [{ concerns: ['acne'] }, /concern/],
    [{ pregnant: 'yes' }, /true or false/],
    [{ eveningReminder: 1440 }, /minutes after midnight/],
    [{ timeZone: 'Mars/Olympus' }, /time zone/],
    ['nope', /JSON object/],
    [{}, /Nothing to change/],
  ])('rejects %j', async (input, message) => {
    const { store } = fakeStore()
    const res = await putProfile(store, ME, input)
    expect(res.status).toBe(400)
    expect((res.body as { error: string }).error).toMatch(message)
  })
})

describe('products', () => {
  it('searches brand and name, ignoring very short queries', async () => {
    const { store } = fakeStore(catalogue)
    expect((await searchProducts(store, 'r')).body).toEqual({ products: [] })
    const res = (await searchProducts(store, 'good mol')).body as { products: Product[] }
    expect(res.products.map((p) => p.id)).toEqual(['p-retinal'])
  })
})

describe('shelf', () => {
  it('adds catalogue products with their default usage', async () => {
    const { store } = fakeStore(catalogue)
    const res = await addToShelf(store, ME, { productId: 'p-patch' }, NOW)
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ item: { name: 'Original Patch', usage: 'as_needed' } })
  })

  it('adds a product by name', async () => {
    const { store } = fakeStore()
    const res = await addToShelf(store, ME, { custom: { name: 'Grandma’s cold cream', step: 'moisturise' } }, NOW)
    expect(res.body).toMatchObject({ item: { productId: null, name: 'Grandma’s cold cream', activeClass: null } })
  })

  it.each([
    [{ productId: 'missing' }, 404],
    [{ custom: { name: '', step: 'treat' } }, 400],
    [{ custom: { name: 'X', step: 'serum' } }, 400],
    [{ custom: { name: 'X', step: 'treat', activeClass: 'magic' } }, 400],
    [{ productId: 'p-cream', usage: 'weekly' }, 400],
    [{}, 400],
  ])('rejects %j', async (input, status) => {
    const { store } = fakeStore(catalogue)
    expect((await addToShelf(store, ME, input, NOW)).status).toBe(status)
  })

  it('retires and restores an item, but only the user’s own', async () => {
    const { store } = fakeStore(catalogue)
    const added = (await addToShelf(store, ME, { productId: 'p-retinal' }, NOW)).body as { item: { id: string } }
    expect((await updateShelf(store, ME, added.item.id, { inUse: false }, NOW)).body).toMatchObject({ item: { inUse: false } })
    expect((await updateShelf(store, OTHER, added.item.id, { inUse: false }, NOW)).status).toBe(404)
    expect((await updateShelf(store, ME, added.item.id, {}, NOW)).status).toBe(400)
  })
})

describe('week', () => {
  it('plans from Monday in the user’s time zone', async () => {
    const { store } = await setUp()
    const res = await getWeek(store, ME, NOW)
    const body = res.body as { today: string; weekStart: string; nights: { date: string; kind: string }[]; morning: { name: string }[] }
    expect(body.today).toBe('2026-12-09')
    expect(body.weekStart).toBe('2026-12-07')
    expect(body.nights.map((n) => n.kind)).toEqual(['recovery', 'active', 'recovery', 'recovery', 'active', 'recovery', 'recovery'])
    expect(body.morning.map((m) => m.name)).toEqual(['CeraVe Hydrating Facial Cleanser', 'CeraVe Moisturizing Cream', 'La Roche-Posay Anthelios SPF 60'])
  })

  it('uses the user’s own date across midnight UTC', async () => {
    const { store } = await setUp()
    const lateNight = new Date('2026-12-10T03:00:00Z') // 10pm on the 9th in New York
    expect(((await getWeek(store, ME, lateNight)).body as { today: string }).today).toBe('2026-12-09')
  })

  it('pauses active nights after a red-skin check-in', async () => {
    const { store } = await setUp()
    await addSkinCheckin(store, ME, { feeling: 'red' }, new Date('2026-12-07T15:00:00Z'))
    const body = (await getWeek(store, ME, NOW)).body as { nights: { kind: string }[] }
    expect(body.nights.slice(0, 3).every((n) => n.kind === 'recovery')).toBe(true)
  })

  it('respects pregnancy', async () => {
    const { store } = await setUp()
    await putProfile(store, ME, { pregnant: true })
    const body = (await getWeek(store, ME, NOW)).body as { nights: { kind: string }[]; notes: string[] }
    expect(body.nights.every((n) => n.kind === 'recovery')).toBe(true)
    expect(body.notes.join(' ')).toMatch(/pregnan/)
  })
})

describe('week: last night and today’s check-in', () => {
  type Week = { nights: { kind: string; active: { id: string } | null }[]; lastNight: { date: string; kind: string; activeName: string | null; activeDone: boolean }; checkinToday: string | null; reminders: { morning: number; evening: number } }
  const tue = new Date('2026-12-08T15:00:00Z') // Tuesday 10am in New York; Monday night was recovery
  it('reports last night and whether its active was ticked', async () => {
    const { store } = await setUp()
    const wed = (await getWeek(store, ME, NOW)).body as Week // Wednesday: last night is Tuesday, an active night
    expect(wed.lastNight).toMatchObject({ date: '2026-12-08', kind: 'active', activeDone: false })
    expect(wed.lastNight.activeName).toBeTruthy()
    const activeId = wed.nights[1].active!.id
    await setCheck(store, ME, { day: '2026-12-08', routine: 'night', shelfItemId: activeId, done: true }, NOW)
    const after = (await getWeek(store, ME, NOW)).body as Week & { checkedYesterday: unknown[] }
    expect(after.lastNight.activeDone).toBe(true)
    expect(after.checkedYesterday).toEqual([{ routine: 'night', shelfItemId: activeId }])
    expect(((await getWeek(store, ME, tue)).body as Week).lastNight.kind).toBe('recovery')
  })

  it('looks back into last week on a Monday', async () => {
    const { store } = await setUp()
    const mon = new Date('2026-12-07T15:00:00Z')
    expect(((await getWeek(store, ME, mon)).body as Week).lastNight).toMatchObject({ date: '2026-12-06', kind: 'recovery', activeName: null })
  })

  it('returns today’s check-in and the reminder times', async () => {
    const { store } = await setUp()
    expect(((await getWeek(store, ME, NOW)).body as Week).checkinToday).toBeNull()
    await addSkinCheckin(store, ME, { feeling: 'fine' }, NOW)
    const body = (await getWeek(store, ME, NOW)).body as Week
    expect(body.checkinToday).toBe('fine')
    expect(body.reminders).toEqual({ morning: 450, evening: 1290 })
  })
})

describe('week: used nights, the next seven nights and recovery', () => {
  type Night = { date: string; kind: string; active: { id: string } | null; activeDone: boolean }
  type Week = { nights: Night[]; ahead: Night[]; recovery: { through: string; canUndo: boolean } | null }
  const week = async (store: Awaited<ReturnType<typeof setUp>>['store'], at = NOW) => (await getWeek(store, ME, at)).body as Week

  it('marks a night whose active was ticked', async () => {
    const { store } = await setUp()
    const tue = (await week(store)).nights[1]
    expect(tue.activeDone).toBe(false)
    await setCheck(store, ME, { day: tue.date, routine: 'night', shelfItemId: tue.active!.id, done: true }, NOW)
    expect((await week(store)).nights[1].activeDone).toBe(true)
  })

  it('returns the seven nights from today, into next week', async () => {
    const { store } = await setUp()
    const ahead = (await week(store)).ahead
    expect(ahead.map((n) => n.date)).toEqual(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'])
  })

  it('reports recovery after an irritated check-in, undoable the same day only', async () => {
    const { store } = await setUp()
    expect((await week(store)).recovery).toBeNull()
    await addSkinCheckin(store, ME, { feeling: 'red' }, NOW)
    expect((await week(store)).recovery).toEqual({ through: '2026-12-11', canUndo: true })
    const thu = new Date('2026-12-10T15:00:00Z')
    expect((await week(store, thu)).recovery).toEqual({ through: '2026-12-11', canUndo: false })
    expect((await week(store, new Date('2026-12-12T15:00:00Z'))).recovery).toBeNull()
  })

  it('a later answer the same day keeps the irritated one undoable', async () => {
    const { store } = await setUp()
    await addSkinCheckin(store, ME, { feeling: 'fine' }, NOW)
    await addSkinCheckin(store, ME, { feeling: 'red' }, NOW)
    const w = (await getWeek(store, ME, NOW)).body as { checkinToday: string; recovery: unknown; shelfHasNightActives: boolean }
    expect(w.checkinToday).toBe('red')
    expect(w.recovery).toEqual({ through: '2026-12-11', canUndo: true })
    expect(w.shelfHasNightActives).toBe(true)
  })

  it('a calm check-in starts no recovery', async () => {
    const { store } = await setUp()
    await addSkinCheckin(store, ME, { feeling: 'fine' }, NOW)
    expect((await week(store)).recovery).toBeNull()
  })

  it('undo removes today’s check-in and the week goes back to plan', async () => {
    const { store } = await setUp()
    const before = await week(store)
    await addSkinCheckin(store, ME, { feeling: 'tight' }, NOW)
    expect((await week(store)).nights.slice(2, 5).map((n) => n.kind)).toEqual(['recovery', 'recovery', 'recovery'])
    expect((await deleteSkinCheckin(store, ME, NOW)).status).toBe(200)
    const after = await week(store)
    expect(after.recovery).toBeNull()
    expect(after.nights.map((n) => n.kind)).toEqual(before.nights.map((n) => n.kind))
    expect((await deleteSkinCheckin(store, ME, NOW)).status).toBe(404)
  })
})

describe('a skin check-in and the nights around it', () => {
  type Night = { date: string; kind: string; activeDone: boolean }
  type Week = { nights: Night[]; lastNight: Night; recovery: { through: string; canUndo: boolean } | null; pauseStarts: string[] }
  const at = (d: number, hour = 15) => new Date(Date.UTC(2026, 11, d, 0, hour * 60))
  const week = async (store: Awaited<ReturnType<typeof setUp>>['store'], now: Date) => (await getWeek(store, ME, now)).body as Week
  const activeDays = (w: Week) => w.nights.filter((n) => n.kind === 'active').map((n) => n.date.slice(-2))
  /** Ticks (or unticks) the retinal on Tuesday the 8th. */
  async function tick(store: Awaited<ReturnType<typeof setUp>>['store'], done = true, now = at(8, 23)) {
    const retinal = (await store.listShelf(ME)).find((s) => s.activeClass === 'retinoid')!
    await setCheck(store, ME, { day: '2026-12-08', routine: 'night', shelfItemId: retinal.id, done }, now)
  }

  it('keeps a used night when skin is red the next day', async () => {
    const { store } = await setUp()
    await tick(store)
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(9))
    const w = await week(store, at(9))
    expect(activeDays(w)).toEqual(['08'])
    expect(w.nights[1].activeDone).toBe(true)
    expect(w.lastNight).toMatchObject({ kind: 'active', activeDone: true })
    expect(w.recovery).toEqual({ through: '2026-12-11', canUndo: true })
  })

  it('rests the next three nights when tonight’s active is already ticked', async () => {
    const { store } = await setUp()
    await tick(store)
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(8, 23))
    const w = await week(store, at(8, 23))
    expect(activeDays(w)).toEqual(['08'])
    expect(w.nights[1].activeDone).toBe(true)
    expect(w.recovery).toEqual({ through: '2026-12-11', canUndo: true })
    expect(w.pauseStarts).toEqual(['2026-12-09'])
    await tick(store, false)
    const unticked = await week(store, at(8, 23))
    expect(activeDays(unticked)).toEqual(['11'])
    expect(unticked.recovery).toEqual({ through: '2026-12-10', canUndo: true })
    await tick(store)
    await deleteSkinCheckin(store, ME, at(8, 23))
    expect(activeDays(await week(store, at(8, 23)))).toEqual(['08', '11'])
  })

  it('rests last night’s unused active too while the night routine is still showing', async () => {
    const { store } = await setUp()
    // 00:30 on Wednesday in New York: Today still shows Tuesday's routine.
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(9, 5.5))
    const late = await week(store, at(9, 5.5))
    expect(activeDays(late)).toEqual([])
    expect(late.lastNight.kind).toBe('recovery')
    expect(late.recovery).toEqual({ through: '2026-12-11', canUndo: true })
    // By morning Tuesday is an earlier night again.
    expect(activeDays(await week(store, at(9)))).toEqual(['08'])
  })

  it('keeps last night’s used active when skin turns red after midnight', async () => {
    const { store } = await setUp()
    await tick(store)
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(9, 5.5))
    const late = await week(store, at(9, 5.5))
    expect(activeDays(late)).toEqual(['08'])
    expect(late.nights[1].activeDone).toBe(true)
  })

  it('remembers on Monday that Friday’s active was used before the check-in', async () => {
    const { store } = await setUp()
    const retinal = (await store.listShelf(ME)).find((s) => s.activeClass === 'retinoid')!
    await setCheck(store, ME, { day: '2026-12-11', routine: 'night', shelfItemId: retinal.id, done: true }, at(11, 23))
    await addSkinCheckin(store, ME, { feeling: 'tight' }, at(11, 23))
    const w = await week(store, at(14))
    expect(w.recovery).toEqual({ through: '2026-12-14', canUndo: false })
    expect(w.lastNight).toMatchObject({ date: '2026-12-13', kind: 'recovery' })
    expect(activeDays(w)).toEqual(['15', '18'])
  })
})

describe('changing the shelf midweek', () => {
  type Night = { date: string; kind: string; active: { id: string } | null }
  type Week = { nights: Night[]; lastNight: { kind: string; activeName: string | null; activeDone: boolean } }
  type Item = { item: { id: string; inUse: boolean; startedOn: string | null; retiredOn: string | null } }
  type Store = Awaited<ReturnType<typeof setUp>>['store']
  const day = (d: number, hour = 15) => new Date(Date.UTC(2026, 11, d, hour))
  const week = async (store: Store, at: Date) => (await getWeek(store, ME, at)).body as Week
  const actives = async (store: Store, at: Date) => (await week(store, at)).nights.filter((n) => n.active).map((n) => n.active!.id)
  const idOf = async (store: Store, name: string) => (await store.listShelf(ME)).find((s) => s.name === name)!.id
  const tick = (store: Store, id: string, at: Date, date: string) => setCheck(store, ME, { day: date, routine: 'night', shelfItemId: id, done: true }, at)

  it('swaps from tonight and leaves earlier nights alone', async () => {
    const { store } = await setUp()
    const old = await idOf(store, 'Retinal Serum')
    await tick(store, old, day(8), '2026-12-08')
    const { item } = (await addToShelf(store, ME, { productId: 'p-crystal', retire: [old] }, day(9))).body as Item
    expect(item).toMatchObject({ inUse: true, startedOn: '2026-12-09' })
    expect(await actives(store, day(9))).toEqual([old, item.id])
    expect((await week(store, day(9))).lastNight).toMatchObject({ kind: 'active', activeName: 'Good Molecules Retinal Serum', activeDone: true })
  })

  it('swaps tonight when tonight’s active isn’t ticked yet', async () => {
    const { store } = await setUp()
    const old = await idOf(store, 'Retinal Serum')
    const { item } = (await addToShelf(store, ME, { productId: 'p-crystal', retire: [old] }, day(8))).body as Item
    expect((await week(store, day(8))).nights[1].active?.id).toBe(item.id)
  })

  it('waits until tomorrow when tonight’s active is already ticked', async () => {
    const { store } = await setUp()
    const old = await idOf(store, 'Retinal Serum')
    await tick(store, old, day(8), '2026-12-08')
    const { item } = (await addToShelf(store, ME, { productId: 'p-crystal', retire: [old] }, day(8))).body as Item
    expect(item.startedOn).toBe('2026-12-09')
    expect((await store.listShelf(ME)).find((s) => s.id === old)).toMatchObject({ inUse: false, retiredOn: '2026-12-09' })
    expect((await week(store, day(8))).nights[1].active?.id).toBe(old)
    // Tonight's tick can still be undone and redone, but not tomorrow's.
    expect((await tick(store, old, day(8), '2026-12-08')).status).toBe(200)
    expect((await tick(store, old, day(9), '2026-12-09')).status).toBe(400)
  })

  it('starts other products today, whatever is ticked', async () => {
    const { store } = await setUp()
    await tick(store, await idOf(store, 'Retinal Serum'), day(8), '2026-12-08')
    expect(((await addToShelf(store, ME, { productId: 'p-cream' }, day(8))).body as Item).item.startedOn).toBe('2026-12-08')
  })

  it('never says an active was skipped on a night before it was added', async () => {
    const { store } = await setUp()
    await updateShelf(store, ME, await idOf(store, 'Retinal Serum'), { inUse: false }, SET_UP)
    await addToShelf(store, ME, { productId: 'p-bha' }, day(9))
    expect((await week(store, day(9))).lastNight).toMatchObject({ kind: 'recovery', activeName: null })
  })

  it('brings a product back from tonight', async () => {
    const { store } = await setUp()
    const id = await idOf(store, 'Retinal Serum')
    await updateShelf(store, ME, id, { inUse: false }, day(9))
    expect(await actives(store, day(9))).toEqual([id])
    await updateShelf(store, ME, id, { inUse: true }, day(9, 18))
    expect(await actives(store, day(9))).toEqual([id, id])
    await updateShelf(store, ME, id, { inUse: false }, day(9))
    await updateShelf(store, ME, id, { inUse: true }, day(12))
    // Tuesday was used and Friday was missed while it was retired.
    expect(await actives(store, day(12))).toEqual([id])
    expect((await store.listShelf(ME)).find((s) => s.id === id)).toMatchObject({ inUse: true, startedOn: '2026-12-12', retiredOn: null })
  })

  it.each(['not_scheduled', 'as_needed', 'morning'])('keeps past nights when usage changes to %s and back', async (usage) => {
    const { store } = await setUp()
    const first = await idOf(store, 'Retinal Serum')
    await addToShelf(store, ME, { productId: 'p-crystal' }, SET_UP)
    const before = await actives(store, day(9))
    await tick(store, before[0], day(8), '2026-12-08')
    const used = before[0]
    const other = (await store.listShelf(ME)).find((s) => s.activeClass === 'retinoid' && s.id !== used)!.id
    expect([used, other]).toContain(first)
    await updateShelf(store, ME, used, { usage }, day(9))
    expect(await actives(store, day(9))).toEqual([used, other])
    expect((await week(store, day(9))).lastNight.activeDone).toBe(true)
    await updateShelf(store, ME, used, { usage: 'auto' }, day(9))
    expect((await actives(store, day(9)))[0]).toBe(used)
  })

  it('only changes the usage of a product in use', async () => {
    const { store } = await setUp()
    const id = await idOf(store, 'Retinal Serum')
    expect((await updateShelf(store, ME, id, { inUse: false, usage: 'as_needed' }, NOW)).status).toBe(400)
  })

  it('drops history too old to show', async () => {
    const { store } = await setUp()
    const id = await idOf(store, 'Retinal Serum')
    await updateShelf(store, ME, id, { inUse: false }, new Date('2026-11-10T15:00:00Z'))
    await updateShelf(store, ME, id, { inUse: true }, day(9))
    expect((await store.listShelf(ME)).find((s) => s.id === id)!.earlier).toEqual([])
  })

  it('still takes ticks for nights before a product was retired', async () => {
    const { store } = await setUp()
    const id = await idOf(store, 'Retinal Serum')
    await updateShelf(store, ME, id, { inUse: false }, day(9))
    expect((await tick(store, id, day(9), '2026-12-08')).status).toBe(200)
    expect((await tick(store, id, day(9), '2026-12-09')).status).toBe(400)
  })

  it('schedules a product that was kept out of the week, from tonight', async () => {
    const { store } = await setUp()
    const old = await idOf(store, 'Retinal Serum')
    const { item } = (await addToShelf(store, ME, { productId: 'p-crystal', usage: 'not_scheduled' }, day(7))).body as Item
    expect(await actives(store, day(9))).toEqual([old, old])
    const res = await updateShelf(store, ME, item.id, { usage: 'auto', retire: [old] }, day(9))
    expect(res.body).toMatchObject({ item: { startedOn: '2026-12-09' } })
    expect(await actives(store, day(9))).toEqual([old, item.id])
  })

  it('only swaps the user’s own in-use products of the same kind', async () => {
    const { store } = await setUp()
    const old = await idOf(store, 'Retinal Serum')
    const cream = await idOf(store, 'Moisturizing Cream')
    const count = (await store.listShelf(ME)).length
    const add = (user: string, body: unknown) => addToShelf(store, user, body, NOW).then((r) => r.status)
    expect(await add(ME, { productId: 'p-bha', retire: [old] })).toBe(400)
    expect(await add(ME, { productId: 'p-crystal', retire: [cream] })).toBe(400)
    expect(await add(ME, { productId: 'p-crystal', retire: 'all' })).toBe(400)
    expect(await add(ME, { productId: 'p-crystal', retire: ['nope'] })).toBe(404)
    expect(await add(OTHER, { productId: 'p-crystal', retire: [old] })).toBe(404)
    expect((await updateShelf(store, ME, old, { inUse: false, retire: [old] }, NOW)).status).toBe(400)
    const shelf = await store.listShelf(ME)
    expect(shelf).toHaveLength(count)
    expect(shelf.every((s) => s.inUse)).toBe(true)
  })
})

describe('checks', () => {
  it('ticks and unticks a step and reports it in the week', async () => {
    const { store } = await setUp()
    const shelf = ((await getMe(store, ME)).body as { shelf: { id: string }[] }).shelf
    const check = { day: '2026-12-09', routine: 'morning', shelfItemId: shelf[0].id }
    expect((await setCheck(store, ME, { ...check, done: true }, NOW)).status).toBe(200)
    expect(((await getWeek(store, ME, NOW)).body as { checked: unknown[] }).checked).toHaveLength(1)
    await setCheck(store, ME, { ...check, done: false }, NOW)
    expect(((await getWeek(store, ME, NOW)).body as { checked: unknown[] }).checked).toHaveLength(0)
  })

  it('refuses another user’s item and bad input', async () => {
    const { store } = await setUp()
    const shelf = ((await getMe(store, ME)).body as { shelf: { id: string }[] }).shelf
    expect((await setCheck(store, OTHER, { day: '2026-12-09', routine: 'night', shelfItemId: shelf[0].id, done: true }, NOW)).status).toBe(404)
    expect((await setCheck(store, ME, { day: '9 Dec', routine: 'night', shelfItemId: shelf[0].id, done: true }, NOW)).status).toBe(400)
  })

  it('only allows ticks from the last week, and not for retired products', async () => {
    const { store } = await setUp()
    const shelf = ((await getMe(store, ME)).body as { shelf: { id: string }[] }).shelf
    const tick = (day: string) => setCheck(store, ME, { day, routine: 'night', shelfItemId: shelf[0].id, done: true }, NOW)
    expect((await tick('2026-12-10')).status).toBe(400)
    expect((await tick('2026-12-02')).status).toBe(400)
    expect((await tick('2026-12-03')).status).toBe(200)
    await updateShelf(store, ME, shelf[0].id, { inUse: false }, NOW)
    expect((await tick('2026-12-09')).status).toBe(400)
  })
})

describe('skin check-ins', () => {
  it('records the feeling on the user’s local day', async () => {
    const { store, skin } = await setUp()
    const res = await addSkinCheckin(store, ME, { feeling: 'tight' }, new Date('2026-12-10T03:00:00Z'))
    expect(res.status).toBe(201)
    expect(skin).toEqual([{ userId: ME, day: '2026-12-09', feeling: 'tight' }])
    expect((await addSkinCheckin(store, ME, { feeling: 'itchy' }, NOW)).status).toBe(400)
  })
})

describe('feedback', () => {
  it('saves notes and one answer per check-in week', async () => {
    const { store } = fakeStore()
    expect((await addFeedback(store, ME, { body: 'Love the why cards', topic: 'idea' })).status).toBe(201)
    expect((await addFeedback(store, ME, { kind: 'week1', wouldMiss: 'very' })).status).toBe(201)
    expect((await addFeedback(store, ME, { kind: 'week1', wouldMiss: 'not' })).status).toBe(409)
    expect((await addFeedback(store, ME, { kind: 'week4', wouldMiss: 'somewhat', body: 'y'.repeat(5000) })).status).toBe(201)
  })

  it.each([
    [{ body: '', topic: 'idea' }],
    [{ body: 'no topic' }],
    [{ body: 'hi', topic: 'complaint' }],
    [{ body: 'x'.repeat(1001), topic: 'other' }],
    [{ kind: 'week1', wouldMiss: 'very', topic: 'idea' }],
    [{ kind: 'week4' }],
    [{ kind: 'note', body: 'hi', topic: 'idea', wouldMiss: 'very' }],
    [{ kind: 'week2', wouldMiss: 'very' }],
  ])('rejects %j', async (input) => {
    const { store } = fakeStore()
    expect((await addFeedback(store, ME, input)).status).toBe(400)
  })
})

describe('send feedback', () => {
  it('saves the topic and only the known context keys', async () => {
    const { store, feedback } = fakeStore()
    const res = await addFeedback(store, ME, {
      body: '  The week skipped a recovery night  ',
      topic: 'broken',
      context: { screen: 'learn', version: 'abc123', userAgent: 'UA', mode: 'night', standalone: true, shelf: ['secret'], email: 'x@y.z' },
    })
    expect(res.status).toBe(201)
    expect(feedback).toEqual([{
      userId: ME, kind: 'note', body: 'The week skipped a recovery night', wouldMiss: null, topic: 'broken',
      context: { screen: 'learn', version: 'abc123', userAgent: 'UA', mode: 'night', standalone: true },
    }])
  })

  it('accepts exactly 1,000 characters and drops a bad mode', async () => {
    const { store, feedback } = fakeStore()
    expect((await addFeedback(store, ME, { body: 'x'.repeat(1000), topic: 'other', context: { mode: 'dusk', userAgent: 'u'.repeat(500) } })).status).toBe(201)
    expect(feedback[0].context).toEqual({ userAgent: 'u'.repeat(300) })
  })
})

describe('helpers', () => {
  it('reads bearer tokens', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def')
    expect(bearerToken('Basic abc')).toBeNull()
    expect(bearerToken(undefined)).toBeNull()
  })

  it('finds today in a time zone', () => {
    expect(todayIn('Asia/Tokyo', new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10')
  })
})
