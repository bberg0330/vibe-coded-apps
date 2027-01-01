import { activeNight, bha, recoveryNight, retinal, testWeek } from '../test/week'
import { isQuietWeek, nightProducts, nightTitle, nightWhen, planChanges, planUpdatedLead, recoveryCopy } from './week'

describe('week', () => {
  it('names each night and lists its products, leading with the active', () => {
    expect(nightTitle(activeNight('2026-12-08', retinal), false)).toBe('Retinoid')
    expect(nightTitle(activeNight('2026-12-10', bha), false)).toBe('Exfoliate')
    expect(nightTitle(recoveryNight('2026-12-09'), false)).toBe('Recovery')
    expect(nightTitle(recoveryNight('2026-12-09'), true)).toBe('Simple night')
    expect(nightProducts(activeNight('2026-12-08', retinal))).toBe('Retinal serum 0.1%, Ceramide cream')
    expect(nightProducts(recoveryNight('2026-12-09'))).toBe('Gentle gel cleanser, Ceramide cream')
  })

  it('places nights before, on and after today', () => {
    expect(nightWhen(recoveryNight('2026-12-08'), '2026-12-09')).toBe('past')
    expect(nightWhen(recoveryNight('2026-12-09'), '2026-12-09')).toBe('tonight')
    expect(nightWhen(recoveryNight('2026-12-10'), '2026-12-09')).toBe('upcoming')
  })

  it('knows a week with no actives', () => {
    expect(isQuietWeek(testWeek())).toBe(false)
    expect(isQuietWeek(testWeek({ shelfHasNightActives: false }))).toBe(true)
    // A retinoid left out (e.g. pregnancy) still counts as an active on the shelf.
    expect(isQuietWeek(testWeek({ nights: testWeek().nights.map((n) => recoveryNight(n.date)) }))).toBe(false)
  })

  it('says how long recovery lasts and when actives come back', () => {
    expect(recoveryCopy(testWeek())).toBeNull()
    expect(recoveryCopy(testWeek({ recovery: { through: '2026-12-11', canUndo: true } }))).toEqual({
      title: 'Recovery nights through Fri',
      body: 'Your actives come back on Tuesday.',
    })
  })

  it('lists what a check-in changed and when actives are back', () => {
    const before = [activeNight('2026-12-09', retinal), recoveryNight('2026-12-10'), activeNight('2026-12-11', bha), recoveryNight('2026-12-12'), activeNight('2026-12-13', retinal)]
    const after = [recoveryNight('2026-12-09'), recoveryNight('2026-12-10'), recoveryNight('2026-12-11'), recoveryNight('2026-12-12'), activeNight('2026-12-13', retinal)]
    expect(planChanges(before, after, '2026-12-09')).toEqual([
      { when: 'Tonight', text: 'Retinoid → recovery night' },
      { when: 'Fri', text: 'BHA → recovery night' },
      { when: 'Sun', text: 'Retinoid is back, if your skin feels calm' },
    ])
    expect(planChanges(after, after, '2026-12-09')).toEqual([])
    // Tonight's active was already used, so only later nights change.
    expect(planChanges(before, [before[0], ...after.slice(1)], '2026-12-09')[0]).toEqual({ when: 'Fri', text: 'BHA → recovery night' })
    expect(planUpdatedLead('tight')).toMatch(/^Tight or flaky skin/)
  })
})
