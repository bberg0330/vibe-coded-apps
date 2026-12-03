import { modeAt } from './mode'

const at = (h: number, m = 0) => new Date(2026, 11, 3, h, m)

describe('modeAt', () => {
  it('shows morning during the day', () => {
    expect(modeAt(at(8))).toBe('morning')
    expect(modeAt(at(15))).toBe('morning')
  })

  it('switches to night two hours before the default 9:30pm reminder', () => {
    expect(modeAt(at(19, 29))).toBe('morning')
    expect(modeAt(at(19, 30))).toBe('night')
  })

  it('stays night after midnight until three hours before the morning reminder', () => {
    expect(modeAt(at(1))).toBe('night')
    expect(modeAt(at(4, 29))).toBe('night')
    expect(modeAt(at(4, 30))).toBe('morning')
  })

  it('follows a custom evening reminder', () => {
    const elevenPm = 23 * 60
    expect(modeAt(at(20), elevenPm)).toBe('morning')
    expect(modeAt(at(21), elevenPm)).toBe('night')
  })
})
