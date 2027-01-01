import type { ShelfItem } from '../engine/week'
import type { Week, WeekNight } from '../lib/today'

/** A shelf item for tests; the name defaults to the id. */
export const item = (id: string, step: ShelfItem['step'], activeClass: ShelfItem['activeClass'] = null, name = id): ShelfItem =>
  ({ id, name, step, activeClass, usage: 'auto' })

export const cleanser = item('c', 'cleanse', null, 'Gentle gel cleanser')
export const cream = item('m', 'moisturise', null, 'Ceramide cream')
export const retinal = item('r', 'treat', 'retinoid', 'Retinal serum 0.1%')
export const bha = item('b', 'treat', 'bha', 'BHA 2% liquid')

export const activeNight = (date: string, active: ShelfItem, reason = 'Retinal works best at night.'): WeekNight =>
  ({ date, kind: 'active', active, steps: [cleanser, active, cream], reason, activeDone: false })
export const recoveryNight = (date: string, reason = 'A rest night for your skin.'): WeekNight =>
  ({ date, kind: 'recovery', active: null, steps: [cleanser, cream], reason, activeDone: false })

const dates = ['07', '08', '09', '10', '11', '12', '13'].map((d) => `2026-12-${d}`)

/** Mon 7 to Sun 13 December 2026, today Wednesday 9: retinal on Tuesday and Friday. */
export function testWeek(over: Partial<Week> = {}): Week {
  const nights = dates.map((d, i) => (i === 1 || i === 4 ? activeNight(d, retinal) : recoveryNight(d)))
  return {
    today: '2026-12-09',
    weekStart: '2026-12-07',
    reminders: { morning: 450, evening: 1290 },
    morning: [cleanser, item('v', 'treat', 'vitamin_c', 'Vitamin C 10%'), item('s', 'protect', null, 'SPF 50 fluid')],
    nights,
    ahead: [...nights.slice(2), recoveryNight('2026-12-14'), activeNight('2026-12-15', retinal)],
    notes: [],
    shelfHasNightActives: true,
    checked: [],
    checkedYesterday: [],
    lastNight: { ...recoveryNight('2026-12-08'), activeName: null },
    checkinToday: null,
    pausedThrough: null,
    changesOn: '2026-12-09',
    recovery: null,
    ...over,
  }
}
