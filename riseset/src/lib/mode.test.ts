import { routineAt, themeAt } from './mode'
import { placeFromTimeZone } from './place'

const at = (h: number, m = 0) => new Date(2026, 11, 3, h, m)

describe('routineAt', () => {
  it('shows the morning routine during the day', () => {
    expect(routineAt(at(8))).toBe('morning')
    expect(routineAt(at(15))).toBe('morning')
  })

  it('switches to the night routine two hours before the default 9:30pm reminder', () => {
    expect(routineAt(at(19, 29))).toBe('morning')
    expect(routineAt(at(19, 30))).toBe('night')
  })

  it('keeps the night routine after midnight until three hours before the morning reminder', () => {
    expect(routineAt(at(1))).toBe('night')
    expect(routineAt(at(4, 29))).toBe('night')
    expect(routineAt(at(4, 30))).toBe('morning')
  })

  it('follows a custom evening reminder', () => {
    const reminders = { morning: 7 * 60 + 30, evening: 23 * 60 }
    expect(routineAt(at(20), reminders)).toBe('morning')
    expect(routineAt(at(21), reminders)).toBe('night')
  })

  it('handles an evening reminder after midnight', () => {
    const reminders = { morning: 10 * 60, evening: 60 }
    expect(routineAt(at(22, 59), reminders)).toBe('morning')
    expect(routineAt(at(23), reminders)).toBe('night')
    expect(routineAt(at(6, 59), reminders)).toBe('night')
    expect(routineAt(at(7), reminders)).toBe('morning')
  })
})

describe('themeAt', () => {
  // UTC instants so the test doesn't depend on the machine's time zone.
  const newYork = { lat: 40.7, lon: -74.0 }

  it('uses Morning colours between sunrise and sunset', () => {
    expect(themeAt(new Date('2026-12-03T17:00:00Z'), newYork)).toBe('morning') // noon in New York
  })

  it('uses Night colours after a winter sunset, even in the late afternoon', () => {
    expect(themeAt(new Date('2026-12-03T22:00:00Z'), newYork)).toBe('night') // 5pm, sun set ~4:30pm
  })

  it('uses Night colours before a winter sunrise', () => {
    expect(themeAt(new Date('2026-12-03T11:30:00Z'), newYork)).toBe('night') // 6:30am, sunrise ~7:05am
  })

  it('keeps Morning colours on a summer evening before sunset', () => {
    expect(themeAt(new Date('2026-06-21T00:00:00Z'), newYork)).toBe('morning') // 8pm, sunset ~8:30pm
  })

  it('respects a pinned theme', () => {
    expect(themeAt(new Date('2026-12-03T17:00:00Z'), newYork, 'night')).toBe('night')
    expect(themeAt(new Date('2026-12-03T22:00:00Z'), newYork, 'morning')).toBe('morning')
  })

  it('falls back to sun altitude where the sun never sets', () => {
    expect(themeAt(new Date('2026-06-21T10:00:00Z'), { lat: 78.2, lon: 15.6 })).toBe('morning') // Svalbard midsummer
    expect(themeAt(new Date('2026-12-21T10:00:00Z'), { lat: 78.2, lon: 15.6 })).toBe('night') // polar night
  })
})

describe('placeFromTimeZone', () => {
  it('uses a known city for common zones', () => {
    expect(placeFromTimeZone('America/Chicago')).toEqual({ lat: 41.9, lon: -87.6 })
  })

  it('falls back to the UTC offset for unknown zones', () => {
    const place = placeFromTimeZone('Mars/Olympus', new Date())
    expect(place.lat).toBe(40)
    expect(place.lon).toBeGreaterThanOrEqual(-180)
    expect(place.lon).toBeLessThanOrEqual(180)
  })
})
