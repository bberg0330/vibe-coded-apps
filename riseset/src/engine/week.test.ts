import { planWeek, type ShelfItem, type Profile } from './week'

const item = (id: string, step: ShelfItem['step'], activeClass: ShelfItem['activeClass'] = null, usage: ShelfItem['usage'] = 'auto'): ShelfItem => ({
  id,
  name: id,
  step,
  activeClass,
  usage,
})

const cleanser = item('cleanser', 'cleanse')
const moisturiser = item('cream', 'moisturise')
const spf = item('spf', 'protect')
const vitaminC = item('vitc', 'treat', 'vitamin_c')
const retinal = item('retinal', 'treat', 'retinoid')
const bha = item('bha', 'treat', 'bha')
const aha = item('aha', 'treat', 'aha')
const spotPatch = item('patch', 'treat', null, 'as_needed')

const profile: Profile = { pregnant: false }
const monday = new Date(2026, 11, 7)
const basics = [cleanser, moisturiser, spf]

const activeNights = (plan: ReturnType<typeof planWeek>) =>
  plan.nights.filter((n) => n.kind === 'active').map((n) => n.date.getDay())

describe('planWeek', () => {
  it('plans seven nights starting on the given day', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal], weekStart: monday })
    expect(plan.nights).toHaveLength(7)
    expect(plan.nights[0].date.getDay()).toBe(1)
    expect(plan.nights[6].date.getDay()).toBe(0)
  })

  it('builds the morning routine in order: cleanse, treat, moisturise, protect', () => {
    const plan = planWeek({ profile, shelf: [spf, moisturiser, vitaminC, cleanser], weekStart: monday })
    expect(plan.morning.map((s) => s.id)).toEqual(['cleanser', 'vitc', 'cream', 'spf'])
  })

  it('keeps retinoids and exfoliating acids out of the morning', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal, bha, aha], weekStart: monday })
    expect(plan.morning.map((s) => s.id)).toEqual(['cleanser', 'cream', 'spf'])
  })

  it('starts with at most two active nights a week', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal, bha, aha], weekStart: monday })
    expect(activeNights(plan)).toHaveLength(2)
  })

  it('never puts two actives on the same night', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal, bha], weekStart: monday })
    for (const night of plan.nights) {
      expect(night.steps.filter((s) => s.activeClass).length).toBeLessThanOrEqual(1)
    }
  })

  it('follows every active night with a recovery night', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal, bha], weekStart: monday })
    plan.nights.forEach((night, i) => {
      if (night.kind === 'active' && i < 6) expect(plan.nights[i + 1].kind).toBe('recovery')
    })
  })

  it('alternates different actives across the week, retinoid first', () => {
    const plan = planWeek({ profile, shelf: [...basics, bha, retinal], weekStart: monday })
    const actives = plan.nights.filter((n) => n.kind === 'active').map((n) => n.active?.id)
    expect(actives).toEqual(['retinal', 'bha'])
  })

  it('repeats the only active when there is one', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal], weekStart: monday })
    const actives = plan.nights.filter((n) => n.kind === 'active').map((n) => n.active?.id)
    expect(actives).toEqual(['retinal', 'retinal'])
  })

  it('makes every night a recovery night when there are no night actives', () => {
    const plan = planWeek({ profile, shelf: [...basics, vitaminC], weekStart: monday })
    expect(activeNights(plan)).toEqual([])
    expect(plan.nights[0].steps.map((s) => s.id)).toEqual(['cleanser', 'cream'])
  })

  it('orders night steps cleanse, active, moisturise', () => {
    const plan = planWeek({ profile, shelf: [moisturiser, retinal, cleanser, spf], weekStart: monday })
    const night = plan.nights.find((n) => n.kind === 'active')!
    expect(night.steps.map((s) => s.id)).toEqual(['cleanser', 'retinal', 'cream'])
  })

  it('never schedules as-needed or retired products', () => {
    const retired = { ...bha, id: 'old-bha', inUse: false }
    const plan = planWeek({ profile, shelf: [...basics, spotPatch, retired], weekStart: monday })
    const all = [...plan.morning, ...plan.nights.flatMap((n) => n.steps)].map((s) => s.id)
    expect(all).not.toContain('patch')
    expect(all).not.toContain('old-bha')
  })

  it('leaves retinoids out during pregnancy and says why', () => {
    const plan = planWeek({ profile: { pregnant: true }, shelf: [...basics, retinal, bha], weekStart: monday })
    const actives = plan.nights.filter((n) => n.kind === 'active').map((n) => n.active?.id)
    expect(actives).not.toContain('retinal')
    expect(plan.notes.join(' ')).toMatch(/pregnan/i)
  })

  it('swaps active nights for recovery for three days after red or stinging skin', () => {
    const plan = planWeek({
      profile,
      shelf: [...basics, retinal, bha],
      weekStart: monday,
      skinCheckins: [{ day: new Date(2026, 11, 7), feeling: 'red' }],
    })
    const early = plan.nights.slice(0, 3)
    expect(early.every((n) => n.kind === 'recovery')).toBe(true)
    expect(early[1].reason).toMatch(/break/i)
    expect(activeNights(plan).length).toBeGreaterThan(0)
  })

  it('leaves the nights before a check-in as they were', () => {
    const shelf = [...basics, retinal, bha]
    const { nights } = planWeek({ profile, shelf, weekStart: monday, skinCheckins: [{ day: new Date(2026, 11, 9), feeling: 'red' }] })
    expect(nights.map((n) => n.active?.id ?? null)).toEqual([null, retinal.id, null, null, null, null, null])
    expect(nights.map((n) => /feeling irritated/.test(n.reason))).toEqual([false, false, true, true, true, false, false])
  })

  it('gives each check-in its own recovery nights', () => {
    const days = [new Date(2026, 11, 6), new Date(2026, 11, 11)] // Sunday before, and Friday
    const { nights } = planWeek({ profile, shelf: [...basics, retinal], weekStart: monday, skinCheckins: days.map((day) => ({ day, feeling: 'tight' as const })) })
    expect(nights.map((n) => /feeling irritated/.test(n.reason))).toEqual([true, true, false, false, true, true, true])
  })

  it('ignores skin check-ins that say skin is fine', () => {
    const calm = planWeek({ profile, shelf: [...basics, retinal], weekStart: monday })
    const fine = planWeek({ profile, shelf: [...basics, retinal], weekStart: monday, skinCheckins: [{ day: monday, feeling: 'fine' }] })
    expect(activeNights(fine)).toEqual(activeNights(calm))
  })

  it('keeps an acid cleanser to mornings and never on a night', () => {
    const acidWash = item('sa-wash', 'cleanse', 'bha')
    const plan = planWeek({ profile, shelf: [acidWash, moisturiser, spf, retinal], weekStart: monday })
    expect(plan.morning[0].id).toBe('sa-wash')
    for (const night of plan.nights) expect(night.steps.map((s) => s.id)).not.toContain('sa-wash')
    expect(plan.notes.join(' ')).toMatch(/gentle cleanser/i)
  })

  it('allows only one morning active, preferring vitamin C', () => {
    const bpGel = item('bp-gel', 'treat', 'benzoyl_peroxide')
    const plan = planWeek({ profile, shelf: [...basics, bpGel, vitaminC], weekStart: monday })
    expect(plan.morning.map((s) => s.id)).toEqual(['cleanser', 'vitc', 'cream', 'spf'])
    expect(plan.notes.join(' ')).toMatch(/bp-gel/)
  })

  it('explains products left out because of their usage setting', () => {
    const morningRetinal = { ...retinal, usage: 'morning' as const }
    const nightVitC = { ...vitaminC, usage: 'night' as const }
    const plan = planWeek({ profile, shelf: [...basics, morningRetinal, nightVitC], weekStart: monday })
    expect(activeNights(plan)).toEqual([])
    expect(plan.notes).toHaveLength(2)
  })

  it('describes nights simply when there are no actives at all', () => {
    const plan = planWeek({ profile: { pregnant: true }, shelf: [...basics, retinal], weekStart: monday })
    expect(activeNights(plan)).toEqual([])
    expect(plan.nights[0].reason).not.toMatch(/between active nights/)
  })

  it('prefers a plain cleanser for the morning when there is one', () => {
    const acidWash = item('sa-wash', 'cleanse', 'bha')
    const plan = planWeek({ profile, shelf: [acidWash, cleanser, moisturiser, spf], weekStart: monday })
    expect(plan.morning[0].id).toBe('cleanser')
  })

  it('uses a leave-on acid moisturiser as an active, not the everyday moisturiser', () => {
    const acidCream = item('aha-cream', 'moisturise', 'aha')
    const plan = planWeek({ profile, shelf: [cleanser, acidCream, moisturiser, spf], weekStart: monday })
    expect(plan.morning.map((s) => s.id)).toEqual(['cleanser', 'cream', 'spf'])
    const night = plan.nights.find((n) => n.kind === 'active')!
    expect(night.active?.id).toBe('aha-cream')
    expect(plan.nights.find((n) => n.kind === 'recovery')!.steps.map((s) => s.id)).toEqual(['cleanser', 'cream'])
  })

  it('keeps a vitamin C moisturiser and sunscreen in their everyday places', () => {
    const cream = item('vitc-cream', 'moisturise', 'vitamin_c')
    const screen = item('vitc-spf', 'protect', 'vitamin_c')
    const plan = planWeek({ profile, shelf: [cleanser, vitaminC, cream, screen, retinal], weekStart: monday })
    expect(plan.morning.map((s) => s.id)).toEqual(['cleanser', 'vitc', 'vitc-cream', 'vitc-spf'])
    for (const night of plan.nights) expect(night.steps.map((s) => s.id)).toContain('vitc-cream')
    expect(activeNights(plan)).toEqual([2, 5])
    expect(plan.notes).toEqual([])
  })

  it('doesn’t call a vitamin C moisturiser set to nights unscheduled', () => {
    const plan = planWeek({ profile, shelf: [cleanser, item('vitc-cream', 'moisturise', 'vitamin_c', 'night'), spf], weekStart: monday })
    expect(plan.nights[0].steps.map((s) => s.id)).toContain('vitc-cream')
    expect(plan.notes).toEqual([])
  })

  it('still leaves a benzoyl peroxide moisturiser out', () => {
    const plan = planWeek({ profile, shelf: [cleanser, item('bp-cream', 'moisturise', 'benzoyl_peroxide'), moisturiser, spf], weekStart: monday })
    expect([...plan.morning, ...plan.nights.flatMap((n) => n.steps)].map((s) => s.id)).not.toContain('bp-cream')
  })

  it('gives every night a reason to show in the Why card', () => {
    const plan = planWeek({ profile, shelf: [...basics, retinal, bha], weekStart: monday })
    for (const night of plan.nights) expect(night.reason.length).toBeGreaterThan(10)
  })

  describe('products of the same kind', () => {
    const second = item('crystal', 'treat', 'retinoid')
    const third = item('retinol', 'treat', 'retinoid')
    const weekStart = (w: number) => new Date(2026, 11, 7 + w * 7)
    const ids = (shelf: ShelfItem[], w: number) => planWeek({ profile, shelf, weekStart: weekStart(w) }).nights.flatMap((n) => (n.active ? [n.active.id] : []))

    it('gives two retinoids one night each', () => {
      for (let w = 0; w < 4; w++) expect(ids([...basics, retinal, second], w).sort()).toEqual(['crystal', 'retinal'])
    })

    it('swaps the retinoid week by week beside a BHA, across New Year too', () => {
      const weeks = Array.from({ length: 6 }, (_, w) => ids([...basics, retinal, second, bha], w))
      expect(weeks.every((w) => w[1] === 'bha')).toBe(true)
      for (let w = 1; w < 6; w++) expect(weeks[w][0]).not.toBe(weeks[w - 1][0])
    })

    it('gives all three of a kind a turn', () => {
      const three = [...basics, retinal, second, third]
      const turns = [0, 1, 2].flatMap((w) => ids(three, w))
      for (const id of ['retinal', 'crystal', 'retinol']) expect(turns.filter((t) => t === id)).toHaveLength(2)
    })

    it('keeps every safety rule for any mix, with or without a pause', () => {
      const many = (cls: 'retinoid' | 'bha' | 'aha', n: number) => Array.from({ length: n }, (_, i) => item(`${cls}-${i}`, 'treat', cls))
      for (let r = 0; r <= 3; r++) for (let b = 0; b <= 3; b++) for (let a = 0; a <= 3; a++) for (let w = 0; w < 8; w++) for (const pregnant of [false, true]) for (const paused of [false, true]) {
        const start = weekStart(w)
        const skinCheckins = paused ? [{ day: start, feeling: 'red' as const }] : []
        const { nights } = planWeek({ profile: { pregnant }, shelf: [...basics, ...many('retinoid', r), ...many('bha', b), ...many('aha', a)], weekStart: start, skinCheckins })
        const active = nights.flatMap((n, i) => (n.active ? [i] : []))
        expect(active.length).toBeLessThanOrEqual(2)
        for (const i of active) if (i < 6) expect(nights[i + 1].kind).toBe('recovery')
        expect(nights[0].active).toBeNull()
        for (const n of nights) expect(n.steps.filter((s) => s.activeClass)).toHaveLength(n.active ? 1 : 0)
        if (pregnant) expect(nights.some((n) => n.active?.activeClass === 'retinoid')).toBe(false)
        if (paused) expect(active.every((i) => i > 2)).toBe(true)
      }
    })
  })

  it('only plans a product between its start and retire dates', () => {
    const shelf: ShelfItem[] = [...basics, { ...retinal, inUse: false, retiredOn: '2026-12-09' }, { ...item('crystal', 'treat', 'retinoid'), startedOn: '2026-12-09' }]
    const { nights } = planWeek({ profile, shelf, weekStart: monday })
    expect(nights[1].active?.id).toBe('retinal')
    expect(nights[4].active?.id).toBe('crystal')
  })

  it('builds the morning from the products in use today', () => {
    const serum: ShelfItem = { ...vitaminC, startedOn: '2026-12-10' }
    const names = (today: Date) => planWeek({ profile, shelf: [...basics, serum], weekStart: monday, today }).morning.map((i) => i.id)
    expect(names(new Date(2026, 11, 9))).not.toContain('vitc')
    expect(names(new Date(2026, 11, 10))).toContain('vitc')
  })

  it('leaves out products the user hasn’t scheduled yet', () => {
    const plan = planWeek({ profile, shelf: [...basics, { ...retinal, usage: 'not_scheduled' }], weekStart: monday })
    expect(activeNights(plan)).toEqual([])
  })
})
