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
})
