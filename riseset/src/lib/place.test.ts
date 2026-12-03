import { placeFromTimeZone, standardOffsetHours } from './place'

describe('placeFromTimeZone', () => {
  it('uses a known city for common zones', () => {
    expect(placeFromTimeZone('America/Chicago')).toEqual({ lat: 41.9, lon: -87.6 })
  })

  it('estimates longitude from the zone’s own standard offset, ignoring daylight saving', () => {
    expect(placeFromTimeZone('America/Halifax', new Date('2026-07-01T12:00:00Z'))).toEqual({ lat: 40, lon: -60 })
    expect(placeFromTimeZone('Asia/Kolkata', new Date('2026-01-01T12:00:00Z'))).toEqual({ lat: 40, lon: 82.5 })
  })

  it('puts unknown southern-hemisphere zones in the south', () => {
    expect(placeFromTimeZone('Australia/Adelaide', new Date('2026-01-01T12:00:00Z'))).toEqual({ lat: -35, lon: 142.5 })
  })

  it('reads standard offsets for whole-hour, half-hour and DST zones', () => {
    expect(standardOffsetHours('America/New_York', 2026)).toBe(-5)
    expect(standardOffsetHours('Asia/Kolkata', 2026)).toBe(5.5)
    expect(standardOffsetHours('UTC', 2026)).toBe(0)
    expect(standardOffsetHours('Not/A_Zone', 2026)).toBeUndefined()
  })
})
