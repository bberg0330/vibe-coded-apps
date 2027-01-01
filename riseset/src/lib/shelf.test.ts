import { fitsYourWeek, mondayOf, schedules, sections, type ShelfRow } from './shelf'

const row = (over: Partial<ShelfRow> & Pick<ShelfRow, 'id' | 'step'>): ShelfRow => ({
  productId: null, brand: null, name: over.id, activeClass: null, usage: 'auto', inUse: true, ...over,
})
const now = new Date(2026, 11, 9) // Wednesday 9 Dec 2026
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
    const s = schedules(shelf, false, now)
    expect(s.get('cleanser')).toMatchObject({ label: 'Daily', tone: 'night' })
    expect(s.get('spf')).toMatchObject({ label: 'Mornings', tone: 'morning' })
    expect(s.get('retinal')?.label).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)( · \w+)*$/)
    expect(s.get('patch')).toMatchObject({ label: 'As needed', tone: 'addon' })
  })

  it('marks a retinoid as not scheduled when pregnancy might apply', () => {
    const shelf = [...basics, row({ id: 'retinal', step: 'treat', activeClass: 'retinoid' })]
    expect(schedules(shelf, true, now).get('retinal')).toMatchObject({ label: 'Not scheduled', filters: [] })
  })

  it('groups the shelf by step and leaves retired items out', () => {
    const shelf = [...basics, row({ id: 'old', step: 'treat', inUse: false }), row({ id: 'patch', step: 'other', usage: 'as_needed' })]
    expect(sections(shelf).map((s) => [s.title, s.items.map((i) => i.id)])).toEqual([
      ['Cleanse', ['cleanser']],
      ['Moisturise & protect', ['cream', 'spf']],
      ['Add-ons', ['patch']],
    ])
  })

  it('shows where a new active lands and keeps it apart from the existing one', () => {
    const bha = row({ id: 'bha', step: 'treat', activeClass: 'bha', name: 'BHA liquid' })
    const retinal = row({ id: 'retinal', step: 'treat', activeClass: 'retinoid', name: 'Retinal serum' })
    const before = [...basics, bha]
    const fit = fitsYourWeek(before, [...before, retinal], 'retinal', false, now)
    expect(fit.scheduled).toBe(true)
    expect(fit.days).toHaveLength(7)
    expect(fit.activeNights.some((n) => n.name === 'Retinal serum' && n.change === 'new')).toBe(true)
    expect(fit.keptApartFrom?.name).toBe('BHA liquid')
  })

  const active = (id: string, activeClass: ShelfRow['activeClass'], over: Partial<ShelfRow> = {}) => row({ id, step: 'treat', activeClass, ...over })

  it('labels products waiting their turn, kept out of the week, or retired', () => {
    const shelf = [...basics, active('a', 'retinoid'), active('b', 'retinoid'), active('c', 'retinoid'), active('bha', 'bha'), active('later', 'aha', { usage: 'not_scheduled' }), active('old', 'aha', { inUse: false })]
    const s = schedules(shelf, false, mondayOf(now))
    expect(['a', 'b', 'c'].map((id) => s.get(id)!.label).sort()).toEqual(['In 2 weeks', 'Next week', 'Tue'].sort())
    expect(s.get('later')).toMatchObject({ label: 'Not scheduled', filters: [] })
    expect(s.get('old')).toMatchObject({ label: 'Retired', filters: [] })
  })

  it('shows both nights for an active added midweek', () => {
    const shelf = [...basics, active('retinal', 'retinoid', { startedOn: '2026-12-09' })]
    expect(schedules(shelf, false, now).get('retinal')?.label).toBe('Tue · Fri')
  })

  it('shows next week when the week’s active nights have passed', () => {
    const saturday = new Date(2026, 11, 12)
    const added = active('retinal', 'retinoid', { startedOn: '2026-12-12' })
    const fit = fitsYourWeek(basics, [...basics, added], 'retinal', false, saturday)
    expect(fit).toMatchObject({ scheduled: true, weeksAhead: 1 })
    expect(fit.days[0].date).toBe(14)
  })
})
