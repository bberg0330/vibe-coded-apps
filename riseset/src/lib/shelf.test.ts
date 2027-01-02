import { isoDay } from './days'
import type { Week } from './today'
import { fitsYourWeek, mondayOf, planContext, sameKindScheduled, schedules, sections, sheetState, turnsPreview, withRetired, type PlanContext, type ShelfRow } from './shelf'

const row = (over: Partial<ShelfRow> & Pick<ShelfRow, 'id' | 'step'>): ShelfRow => ({
  productId: null, brand: null, name: over.id, activeClass: null, usage: 'auto', inUse: true, ...over,
})
const now = new Date(2026, 11, 9) // Wednesday 9 Dec 2026
const ctx = (today: Date, pregnant = false, over: Partial<PlanContext> = {}): PlanContext => ({ pregnant, today, changesOn: isoDay(today), pauseStarts: [], ...over })
const basics = [
  row({ id: 'cleanser', step: 'cleanse' }),
  row({ id: 'cream', step: 'moisturise' }),
  row({ id: 'spf', step: 'protect' }),
]

describe('shelf', () => {
  it('finds Monday of the week', () => {
    expect(mondayOf(now).getDate()).toBe(7)
  })

  it('describes when each product is used, in words', () => {
    const shelf = [...basics, row({ id: 'retinal', step: 'treat', activeClass: 'retinoid' }), row({ id: 'patch', step: 'other', usage: 'as_needed' })]
    const s = schedules(shelf, ctx(now))
    expect(s.get('cleanser')).toMatchObject({ label: 'Daily', tone: 'night' })
    expect(s.get('spf')).toMatchObject({ label: 'Mornings', tone: 'morning' })
    expect(s.get('retinal')?.label).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)( · \w+)*$/)
    expect(s.get('patch')).toMatchObject({ label: 'As needed', tone: 'addon' })
  })

  it('schedules a vitamin C moisturiser and sunscreen like any other', () => {
    const s = schedules([basics[0], row({ id: 'c-cream', step: 'moisturise', activeClass: 'vitamin_c' }), row({ id: 'c-spf', step: 'protect', activeClass: 'vitamin_c' })], ctx(now))
    expect(s.get('c-cream')).toMatchObject({ label: 'Daily' })
    expect(s.get('c-spf')).toMatchObject({ label: 'Mornings' })
  })

  it('marks a retinoid as not scheduled when pregnancy might apply', () => {
    const shelf = [...basics, row({ id: 'retinal', step: 'treat', activeClass: 'retinoid' })]
    expect(schedules(shelf, ctx(now, true)).get('retinal')).toMatchObject({ label: 'Not scheduled', filters: [] })
  })

  it('groups the shelf by step with retired items last', () => {
    const shelf = [...basics, row({ id: 'old', step: 'treat', inUse: false }), row({ id: 'patch', step: 'other', usage: 'as_needed' })]
    expect(sections(shelf).map((s) => [s.title, s.items.map((i) => i.id)])).toEqual([
      ['Cleanse', ['cleanser']],
      ['Moisturise & protect', ['cream', 'spf']],
      ['Add-ons', ['patch']],
      ['Retired', ['old']],
    ])
  })

  describe('what a product’s sheet offers', () => {
    const retinal = row({ id: 'r', step: 'treat', activeClass: 'retinoid' })
    const bha = row({ id: 'b', step: 'treat', activeClass: 'bha' })
    const lactic = row({ id: 'a', step: 'treat', activeClass: 'aha' })
    const state = (item: ShelfRow, others: ShelfRow[] = [], pregnant = false) => sheetState([...basics, ...others, item], item, ctx(now, pregnant))

    it('follows whether it is in the week', () => {
      expect(state(retinal)).toBe('in-use')
      expect(state(retinal, [{ ...retinal, id: 'r2' }, bha])).toBe('in-use') // waiting its turn
      expect(state({ ...retinal, usage: 'not_scheduled' })).toBe('not-scheduled')
      expect(state({ ...retinal, inUse: false })).toBe('retired')
      expect(state(row({ id: 'p', step: 'other', usage: 'as_needed' }))).toBe('in-use')
    })

    it('says there is no room for an AHA next to a retinoid and a BHA, however it is set', () => {
      expect(state(lactic, [retinal, bha])).toBe('no-room')
      expect(state({ ...lactic, usage: 'not_scheduled' }, [retinal, bha])).toBe('no-room')
      expect(state({ ...lactic, usage: 'not_scheduled' }, [retinal])).toBe('not-scheduled')
    })

    it('offers to schedule a morning product tonight, even once tonight’s active is ticked', () => {
      const vitaminC = row({ id: 'c', step: 'treat', activeClass: 'vitamin_c', usage: 'night' })
      const tomorrow = ctx(now, false, { changesOn: '2026-12-10' })
      expect(sheetState([...basics, vitaminC], vitaminC, ctx(now))).toBe('not-scheduled')
      expect(sheetState([...basics, vitaminC], vitaminC, tomorrow)).toBe('not-scheduled')
    })

    it('never offers to schedule a retinoid during pregnancy, or a second moisturiser', () => {
      expect(state(retinal, [], true)).toBe('left-out')
      expect(state({ ...retinal, usage: 'not_scheduled' }, [], true)).toBe('left-out')
      expect(state(row({ id: 'm2', step: 'moisturise' }))).toBe('left-out')
    })
  })

  it('shows where a new active lands and keeps it apart from the existing one', () => {
    const bha = row({ id: 'bha', step: 'treat', activeClass: 'bha', name: 'BHA liquid' })
    const retinal = row({ id: 'retinal', step: 'treat', activeClass: 'retinoid', name: 'Retinal serum' })
    const before = [...basics, bha]
    const fit = fitsYourWeek(before, [...before, retinal], 'retinal', ctx(now))
    expect(fit.scheduled).toBe(true)
    expect(fit.days).toHaveLength(7)
    expect(fit.activeNights.some((n) => n.name === 'Retinal serum' && n.change === 'new')).toBe(true)
    expect(fit.keptApartFrom?.name).toBe('BHA liquid')
  })

  const active = (id: string, activeClass: ShelfRow['activeClass'], over: Partial<ShelfRow> = {}) => row({ id, step: 'treat', activeClass, ...over })

  it('labels products waiting their turn, kept out of the week, or retired', () => {
    const shelf = [...basics, active('a', 'retinoid'), active('b', 'retinoid'), active('c', 'retinoid'), active('bha', 'bha'), active('later', 'aha', { usage: 'not_scheduled' }), active('old', 'aha', { inUse: false })]
    const s = schedules(shelf, ctx(mondayOf(now)))
    expect(['a', 'b', 'c'].map((id) => s.get(id)!.label).sort()).toEqual(['In 2 weeks', 'Next week', 'Tue'].sort())
    expect(s.get('later')).toMatchObject({ label: 'Not scheduled', filters: [] })
    expect(s.get('old')).toMatchObject({ label: 'Retired', filters: [] })
  })

  it('shows both nights for an active added midweek', () => {
    const shelf = [...basics, active('retinal', 'retinoid', { startedOn: '2026-12-09' })]
    expect(schedules(shelf, ctx(now)).get('retinal')?.label).toBe('Tue · Fri')
  })

  it('shows next week when the week’s active nights have passed', () => {
    const saturday = new Date(2026, 11, 12)
    const added = active('retinal', 'retinoid', { startedOn: '2026-12-12' })
    const fit = fitsYourWeek(basics, [...basics, added], 'retinal', ctx(saturday))
    expect(fit).toMatchObject({ scheduled: true, weeksAhead: 1 })
    expect(fit.days[0].date).toBe(14)
  })

  it('uses the device’s date without a current week, and survives an incomplete one', () => {
    expect(planContext(null, false, now)).toEqual(ctx(now))
    expect(planContext({ today: '2026-12-11' } as Week, false, now)).toEqual(ctx(new Date(2026, 11, 11)))
  })

  describe('two of the same kind', () => {
    const retinal = active('retinal', 'retinoid')
    const newRetinoid = { step: 'treat', activeClass: 'retinoid', usage: 'auto' } as const
    const ids = (rows: ShelfRow[]) => rows.map((i) => i.id)

    it('finds every scheduled product of the kind, even one waiting its turn', () => {
      const shelf = [...basics, retinal, active('b', 'retinoid'), active('c', 'retinoid'), active('bha', 'bha'), active('off', 'retinoid', { usage: 'not_scheduled' }), active('old', 'retinoid', { inUse: false })]
      expect(ids(sameKindScheduled(shelf, newRetinoid, ctx(now)))).toEqual(['retinal', 'b', 'c'])
      expect(ids(sameKindScheduled(shelf, { ...newRetinoid, id: 'b' }, ctx(now)))).toEqual(['retinal', 'c'])
    })

    it.each([
      ['another kind', [retinal], { ...newRetinoid, activeClass: 'bha' as const }, false],
      ['a retinoid during pregnancy', [retinal], newRetinoid, true],
      ['an acid cleanser', [active('bha', 'bha')], { step: 'cleanse' as const, activeClass: 'bha' as const, usage: 'auto' as const }, false],
      ['a new product for mornings', [retinal], { ...newRetinoid, usage: 'morning' as const }, false],
      ['a new product for when needed', [retinal], { ...newRetinoid, usage: 'as_needed' as const }, false],
      ['an owned one that is only used when needed', [active('r', 'retinoid', { usage: 'as_needed' })], newRetinoid, false],
      ['a second AHA when a retinoid and a BHA fill the week', [retinal, active('bha', 'bha'), active('aha', 'aha')], { ...newRetinoid, activeClass: 'aha' as const }, false],
    ])('doesn’t ask about %s', (_, owned, item, pregnant) => {
      expect(sameKindScheduled([...basics, ...owned], item, ctx(now, pregnant))).toEqual([])
    })

    it('still asks when a recovery pause hides this week’s nights', () => {
      expect(ids(sameKindScheduled([...basics, retinal], newRetinoid, ctx(now, false, { pauseStarts: ['2026-12-09'] })))).toEqual(['retinal'])
    })

    it('says whose turn it is, and when a later first turn comes', () => {
      const added = active('new', 'retinoid', { startedOn: '2026-12-09' })
      const alone = turnsPreview([...basics, retinal, added], 'new', ctx(now))
      expect(alone.days.filter((d) => d.active).map((d) => d.day)).toEqual(['Tue', 'Fri'])
      expect(alone.turns).toHaveLength(2)
      const withBha = [...basics, retinal, active('bha', 'bha'), added]
      const firstTurn = (day: number) => turnsPreview(withBha, 'new', ctx(new Date(2026, 11, day))).turns.find((t) => t.name === 'new')?.when
      // Turns go by calendar week, so the old one can keep a second week first.
      expect([9, 16, 23].map(firstTurn)).toEqual(['Tue 22 Dec', 'Next Tue', 'Tue'])
    })

    it('doesn’t say a product is kept apart from the one it replaced', () => {
      const after = [...withRetired([...basics, retinal], ['retinal'], '2026-12-09'), active('new', 'retinoid', { startedOn: '2026-12-09' })]
      const fit = fitsYourWeek([...basics, retinal], after, 'new', ctx(now))
      expect(fit).toMatchObject({ scheduled: true, keptApartFrom: null, othersMoved: false })
      expect(fit.activeNights.map((n) => [n.day, n.name, n.change])).toEqual([['Tue', 'retinal', 'unchanged'], ['Fri', 'new', 'new']])
    })
  })
})
