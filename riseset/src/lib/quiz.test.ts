import { canContinue, describeSkin, EMPTY_ANSWERS, minutesToTime, timeToMinutes, toggleConcern, toProfile, type QuizAnswers } from './quiz'

const answers = (over: Partial<QuizAnswers>): QuizAnswers => ({ ...EMPTY_ANSWERS, ...over })

describe('quiz', () => {
  it('keeps at most three concerns and toggles them off', () => {
    let c = toggleConcern([], 'breakouts')
    c = toggleConcern(c, 'pores')
    c = toggleConcern(c, 'redness')
    expect(toggleConcern(c, 'dryness')).toEqual(['breakouts', 'pores', 'redness'])
    expect(toggleConcern(c, 'pores')).toEqual(['breakouts', 'redness'])
  })

  it('only continues once each question is answered', () => {
    expect(canContinue(0, EMPTY_ANSWERS)).toBe(false)
    expect(canContinue(0, answers({ concerns: ['pores'] }))).toBe(true)
    expect(canContinue(1, answers({ skinType: 'oily' }))).toBe(true)
    expect(canContinue(3, answers({ pregnancy: 'prefer_not' }))).toBe(true)
    expect(canContinue(4, answers({ morningReminder: 22 * 60, eveningReminder: 21 * 60 }))).toBe(false)
  })

  it('maps answers to the profile, treating "prefer not to say" as pregnant', () => {
    const p = toProfile(answers({ concerns: ['pores'], skinType: 'combination', reactivity: 'sometimes', pregnancy: 'prefer_not' }), 'America/Chicago')
    expect(p).toMatchObject({ skinType: 'combination', sensitive: true, pregnant: true, timeZone: 'America/Chicago' })
    expect(toProfile(answers({ reactivity: 'rarely', pregnancy: 'no' }), 'UTC')).toMatchObject({ sensitive: false, pregnant: false })
  })

  it('converts reminder times', () => {
    expect(minutesToTime(450)).toBe('07:30')
    expect(timeToMinutes('21:30')).toBe(1290)
    expect(timeToMinutes('')).toBeNaN()
  })
})

describe('describeSkin', () => {
  it('matches the Figma example for combination, sensitive skin', () => {
    const s = describeSkin(answers({ concerns: ['breakouts', 'texture'], skinType: 'combination', reactivity: 'sometimes', pregnancy: 'no' }))
    expect(s.title).toBe('Combination, a little sensitive')
    expect(s.description).toMatch(/T-zone/)
    expect(s.goals).toBe('Less breakouts and rough texture')
    expect(s.goEasyOn).toBe('Exfoliating acids: once a week to start')
    expect(s.goodFits).toBe('BHA, retinal and ceramides')
  })

  it('leaves retinal out of good fits when pregnancy might apply', () => {
    const s = describeSkin(answers({ concerns: ['fine_lines'], skinType: 'normal', reactivity: 'rarely', pregnancy: 'prefer_not' }))
    expect(s.goodFits).not.toMatch(/retinal/)
    expect(s.goEasyOn).toMatch(/Retinoids/)
  })

  it('has sensible defaults with no concerns', () => {
    const s = describeSkin(answers({ skinType: 'oily', reactivity: 'rarely', pregnancy: 'no' }))
    expect(s.title).toBe('Oily')
    expect(s.goals).toBe('A simple, steady routine')
    expect(s.goodFits).toBe('Gentle cleanser, moisturiser and SPF')
  })
})
