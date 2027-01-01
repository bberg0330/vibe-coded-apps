import { describe, expect, it } from 'vitest'
import { dueCheckin } from './checkins'
import { addDays } from './days'

const START = '2026-12-01'
const on = (n: number) => addDays(START, n)
const c = (answered: ('week1' | 'week4')[] = []) => ({ startedOn: START, answered })

describe('dueCheckin', () => {
  it.each([
    [6, null], [7, 'week1'], [14, 'week1'], [15, null],
    [27, null], [28, 'week4'], [35, 'week4'], [36, null],
  ])('on day %i shows %s', (n, kind) => {
    expect(dueCheckin(c(), on(n), null)).toBe(kind)
  })

  it('never shows an answered check-in', () => {
    expect(dueCheckin(c(['week1']), on(8), null)).toBeNull()
    expect(dueCheckin(c(['week1']), on(30), null)).toBe('week4')
  })

  it('stays hidden on the day Not now was tapped and comes back the next day', () => {
    expect(dueCheckin(c(), on(9), on(9))).toBeNull()
    expect(dueCheckin(c(), on(10), on(9))).toBe('week1')
  })

  it('shows nothing without a start day', () => {
    expect(dueCheckin(null, on(7), null)).toBeNull()
  })
})
