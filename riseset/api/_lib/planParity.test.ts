import { addDays, isoDay } from '../../src/lib/days'
import { planContext, putBack, turnsPreview, weekFor, withItem, type ShelfRow } from '../../src/lib/shelf'
import type { Week } from '../../src/lib/today'
import { fakeStore } from './fakeStore'
import { addSkinCheckin, addToShelf, getMe, getWeek, putProfile, setCheck, updateShelf } from './handlers'
import type { Product } from './store'

const product = (id: string, activeClass: Product['activeClass'], step: Product['step'] = 'treat'): Product => ({
  id, brand: 'Brand', name: id, step, activeClass, keyIngredients: [], defaultUsage: 'auto',
})
const catalogue = [product('cleanser', null, 'cleanse'), product('retinal', 'retinoid'), product('crystal', 'retinoid'), product('bha', 'bha')]
const ME = 'user-1'
const SET_UP = new Date('2026-11-02T15:00:00Z')

/** The choice screen plans in the browser, so its plan has to be the one the server makes. */
describe('the app’s plan matches the server’s', () => {
  const plans = async (store: Parameters<typeof getWeek>[0], now: Date) => {
    const week = (await getWeek(store, ME, now)).body as Week
    const { shelf, profile } = (await getMe(store, ME)).body as { shelf: ShelfRow[]; profile: { pregnant: boolean } }
    // The device's own date is deliberately wrong: only the server's counts.
    const ctx = planContext(week, profile.pregnant, new Date(2020, 0, 1))
    const server = week.ahead.map((n) => [n.date, n.active?.id ?? null])
    const mine = [...weekFor(shelf, ctx).nights, ...weekFor(shelf, ctx, 1).nights].map((n) => [isoDay(n.date), n.active?.id ?? null])
    const from = mine.findIndex(([d]) => d === week.today)
    return { week, shelf, ctx, server, mine: mine.slice(from, from + 7) }
  }
  const setUp = async (timeZone = 'America/New_York') => {
    const { store } = fakeStore(catalogue)
    await putProfile(store, ME, { timeZone })
    for (const id of ['cleanser', 'retinal', 'bha']) await addToShelf(store, ME, { productId: id }, SET_UP)
    await addToShelf(store, ME, { productId: 'crystal' }, SET_UP)
    return store
  }

  it.each(['America/New_York', 'Pacific/Auckland', 'Pacific/Honolulu'])('through two weeks in %s', async (timeZone) => {
    const store = await setUp(timeZone)
    for (let d = 7; d < 21; d++) {
      const { server, mine } = await plans(store, new Date(Date.UTC(2026, 11, d, 11)))
      expect(mine).toEqual(server)
    }
  })

  it('during a recovery pause and after it has passed', async () => {
    const store = await setUp()
    await addSkinCheckin(store, ME, { feeling: 'red' }, new Date('2026-12-07T15:00:00Z'))
    for (const d of [7, 8, 9, 10, 11, 12, 13]) {
      const { server, mine } = await plans(store, new Date(Date.UTC(2026, 11, d, 15)))
      expect(mine).toEqual(server)
    }
  })

  it('after two check-ins in one week, for the nights already past too', async () => {
    const store = await setUp()
    const at = (d: number) => new Date(Date.UTC(2026, 11, d, 15))
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(7))
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(10))
    const { week, shelf, ctx } = await plans(store, at(10))
    expect(week.nights.every((n) => n.kind === 'recovery')).toBe(true)
    expect(weekFor(shelf, ctx).nights.every((n) => n.kind === 'recovery')).toBe(true)
  })

  it('when skin turns red on a night whose active is ticked', async () => {
    const store = await setUp()
    const at = (d: number) => new Date(Date.UTC(2026, 11, d, 23))
    const { week } = await plans(store, at(8))
    await setCheck(store, ME, { day: '2026-12-08', routine: 'night', shelfItemId: week.nights[1].active!.id, done: true }, at(8))
    await addSkinCheckin(store, ME, { feeling: 'red' }, at(8))
    for (const d of [8, 9, 10, 11, 12, 13, 14]) {
      const { server, mine } = await plans(store, at(d))
      expect(mine).toEqual(server)
    }
  })

  it.each([false, true])('for a product about to be added (tonight’s active ticked: %s)', async (ticked) => {
    const { store } = fakeStore(catalogue)
    await putProfile(store, ME, { timeZone: 'America/New_York' })
    for (const id of ['cleanser', 'retinal']) await addToShelf(store, ME, { productId: id }, SET_UP)
    const tuesday = new Date('2026-12-08T22:00:00Z')
    const before = await plans(store, tuesday)
    const retinal = before.shelf.find((s) => s.name === 'retinal')!
    if (ticked) await setCheck(store, ME, { day: '2026-12-08', routine: 'night', shelfItemId: retinal.id, done: true }, tuesday)
    const { ctx, shelf } = await plans(store, tuesday)
    expect(ctx.changesOn).toBe(ticked ? addDays('2026-12-08', 1) : '2026-12-08')
    const preview = turnsPreview([...shelf, { ...retinal, id: 'new', name: 'crystal', startedOn: ctx.changesOn }], 'new', ctx)
    await addToShelf(store, ME, { productId: 'crystal' }, tuesday)
    const after = (await getWeek(store, ME, tuesday)).body as Week
    const names = after.nights.flatMap((n) => (n.active ? [n.active.name.replace('Brand ', '')] : []))
    expect(preview.turns.slice(0, names.length).map((t) => t.name)).toEqual(names)
  })

  it.each([false, true])('for a product brought back in its old place (retired this week: %s)', async (thisWeek) => {
    const store = await setUp()
    const at = (day: number) => new Date(Date.UTC(2026, 11, day, 15))
    const find = async (name: string) => (await plans(store, at(10))).shelf.find((s) => s.name === name)!
    const retinal = await find('retinal')
    await updateShelf(store, ME, retinal.id, { inUse: false }, at(thisWeek ? 9 : 1))
    const { ctx, shelf } = await plans(store, at(10))
    const old = shelf.find((s) => s.id === retinal.id)!
    const preview = turnsPreview(withItem(shelf, putBack(old, 'auto', ctx)), old.id, ctx)
    await updateShelf(store, ME, retinal.id, { inUse: true, usage: 'auto' }, at(10))
    const after = (await getWeek(store, ME, at(10))).body as Week
    const names = after.nights.flatMap((n) => (n.active ? [n.active.name.replace('Brand ', '')] : []))
    expect(names).toHaveLength(2)
    expect(preview.turns.slice(0, 2).map((t) => t.name)).toEqual(names)
  })
})
