import type { ShelfItem } from '../engine/week'
import { allDone, askCheckin, checkinThanks, currentRoutine, dateLabel, missedLastNight, routineView, stepLabel, stepsSummary, stepWhy, type Week } from './today'

const item = (id: string, step: ShelfItem['step'], activeClass: ShelfItem['activeClass'] = null): ShelfItem => ({ id, name: id, step, activeClass, usage: 'auto' })
const cleanser = item('cleanser', 'cleanse')
const cream = item('cream', 'moisturise')
const retinal = item('retinal', 'treat', 'retinoid')
const days = ['07', '08', '09', '10', '11', '12', '13']
const week = (over: Partial<Week> = {}): Week => ({
  today: '2026-12-09',
  weekStart: '2026-12-07',
  reminders: { morning: 450, evening: 1290 },
  morning: [cleanser, cream, item('spf', 'protect')],
  nights: days.map((d, i) => (i === 1 || i === 4
    ? { date: `2026-12-${d}`, kind: 'active' as const, active: retinal, steps: [cleanser, retinal, cream], reason: 'Retinoid night.', activeDone: false }
    : { date: `2026-12-${d}`, kind: 'recovery' as const, active: null, steps: [cleanser, cream], reason: 'Recovery night.', activeDone: false })),
  notes: [],
  checked: [],
  checkedYesterday: [],
  lastNight: { date: '2026-12-08', kind: 'active', active: null, steps: [], reason: '', activeName: 'retinal', activeDone: false },
  checkinToday: null,
  ahead: [],
  pauseStarts: [],
  changesOn: '2026-12-09',
  recovery: null,
  shelfHasNightActives: true,
  ...over,
})

describe('today', () => {
  it('picks the routine from the reminders, and keeps last night after midnight', () => {
    expect(currentRoutine(week(), new Date(2026, 11, 9, 8, 0))).toEqual({ routine: 'morning', day: '2026-12-09' })
    expect(currentRoutine(week(), new Date(2026, 11, 9, 21, 0))).toEqual({ routine: 'night', day: '2026-12-09' })
    expect(currentRoutine(week(), new Date(2026, 11, 9, 1, 0))).toEqual({ routine: 'night', day: '2026-12-08' })
  })

  it('builds a night with its title, Why card and ticks', () => {
    const w = week({ checkedYesterday: [{ routine: 'night', shelfItemId: 'retinal' }] })
    const v = routineView(w, 'night', '2026-12-08')!
    expect(v.title).toBe('Retinoid night')
    expect(v.why).toEqual({ title: 'Why tonight', body: 'Retinoid night.' })
    expect([...v.done]).toEqual(['retinal'])
    expect(routineView(w, 'night', '2026-12-09')!.title).toBe('Recovery night')
    expect(routineView(w, 'night', '2026-12-20')).toBeNull()
  })

  it('after midnight on a Monday, shows Sunday night from the previous week', () => {
    const sunday = { date: '2026-12-06', kind: 'recovery' as const, active: null, steps: [cleanser, cream], reason: 'Rest.', activeName: null, activeDone: false }
    const w = week({ today: '2026-12-07', lastNight: sunday })
    const now = currentRoutine(w, new Date(2026, 11, 7, 1, 0))
    expect(now).toEqual({ routine: 'night', day: '2026-12-06' })
    expect(routineView(w, now.routine, now.day)!.steps).toEqual([cleanser, cream])
  })

  it('knows when a routine is done', () => {
    const w = week({ checked: ['cleanser', 'cream', 'spf'].map((id) => ({ routine: 'morning' as const, shelfItemId: id })) })
    expect(allDone(routineView(w, 'morning', '2026-12-09')!)).toBe(true)
    expect(allDone(routineView(w, 'night', '2026-12-09')!)).toBe(false)
  })

  it('asks for a check-in and notes a missed night only after an active night', () => {
    const used = week({ lastNight: { ...week().lastNight, activeDone: true } })
    expect(askCheckin(used)).toBe(true)
    expect(askCheckin({ ...used, checkinToday: 'fine' })).toBe(false)
    expect(missedLastNight(used)).toBe(false)
    // Skipped: note it, but don't ask about a night that didn't happen.
    expect(missedLastNight(week())).toBe(true)
    expect(askCheckin(week())).toBe(false)
    const recovery = week({ lastNight: { date: '2026-12-08', kind: 'recovery', active: null, steps: [], reason: '', activeName: null, activeDone: false } })
    expect(askCheckin(recovery)).toBe(false)
    expect(missedLastNight(recovery)).toBe(false)
    // Neither shows while skin is resting: tonight isn't "as planned", and they've just told us how it feels.
    const resting = { through: '2026-12-11', canUndo: false }
    expect(askCheckin({ ...used, recovery: resting })).toBe(false)
    expect(missedLastNight(week({ recovery: resting }))).toBe(false)
  })

  it('thanks the user and says how long recovery lasts', () => {
    expect(checkinThanks('red', '2026-12-09')).toBe('Thanks. Recovery nights through Friday.')
    expect(checkinThanks('fine', '2026-12-09')).toBe('Thanks.')
  })

  it('formats labels', () => {
    expect(dateLabel('2026-12-09', 'morning')).toBe('WEDNESDAY 9 · MORNING')
    expect(stepLabel(1, 'treat')).toBe('STEP 2 · TREAT')
    expect(stepsSummary([cleanser, retinal, cream])).toBe('3 steps · about 4 minutes')
  })

  it('explains a retinoid with a pregnancy caution and no promised results', () => {
    const w = stepWhy(retinal, 'night')
    expect(w.caution).toMatch(/pregnancy/)
    expect(`${w.what} ${w.why} ${w.how}`).not.toMatch(/weeks|cure|treat acne|heal/i)
  })

  it('gives a vitamin C sunscreen or moisturiser the everyday tips, not the serum’s', () => {
    for (const step of ['moisturise', 'protect'] as const) expect(stepWhy(item('c', step, 'vitamin_c'), 'morning')).toEqual(stepWhy(item('c', step), 'morning'))
    expect(stepWhy(item('c', 'treat', 'vitamin_c'), 'morning').how).toMatch(/few drops/)
    const steps = [cleanser, item('cream', 'moisturise', 'vitamin_c'), item('spf', 'protect', 'vitamin_c')]
    expect(routineView(week({ morning: steps }), 'morning', '2026-12-09')!.why!.body).toBe('Cleanse, moisturise and protect: a short routine that keeps skin comfortable all day.')
    expect(stepsSummary(steps)).toBe('3 steps · about 3 minutes')
  })
})
