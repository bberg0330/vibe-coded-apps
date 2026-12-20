import { describe, expect, it } from 'vitest'
import { parseReleaseDate, settlingFilters, settlingSince, settlingSinceYear, stillSettling } from './scoreFreshness'

const NOW = new Date('2026-12-19T23:30:00Z')

describe('settlingSince', () => {
  it('is the date 90 days back, in UTC', () => expect(settlingSince(NOW)).toBe('2026-09-20'))
})

describe('settlingSinceYear', () => {
  it('is last year', () => expect(settlingSinceYear(NOW)).toBe(2025))
})

describe('stillSettling', () => {
  it('goes by the release date when there is one, counting day 90 and films not out yet', () => {
    expect(stillSettling({ released: '2026-09-20', year: 2026 }, NOW)).toBe(true)
    expect(stillSettling({ released: '2026-09-19', year: 2026 }, NOW)).toBe(false)
    expect(stillSettling({ released: '2027-05-01', year: 2027 }, NOW)).toBe(true)
  })
  it('goes by the year without one: this year and last', () => {
    expect(stillSettling({ year: 2025 }, NOW)).toBe(true)
    expect(stillSettling({ year: 2024 }, NOW)).toBe(false)
  })
  it('counts a film with neither as settling: usually one not out yet, which TMDB will date', () => {
    expect(stillSettling({ released: null, year: null }, NOW)).toBe(true)
    expect(stillSettling({}, NOW)).toBe(true)
  })
})

describe('settlingFilters', () => {
  it('states the same rule as stillSettling, one PostgREST condition per kind of film', () => {
    expect(settlingFilters(NOW)).toEqual([
      'released.gte.2026-09-20',
      'released.is.null,year.gte.2025',
      'released.is.null,year.is.null',
    ])
  })

  it('agrees with stillSettling on every kind of film', () => {
    // Just enough PostgREST to read these conditions: comma-joined `col.gte.value` and `col.is.null`.
    type Row = { released: string | null; year: number | null }
    const holds = (row: Row, condition: string) => condition.split(',').every((part) => {
      const [col, op, value] = part.split('.') as [keyof Row, string, string]
      if (op === 'is') return row[col] === null
      return row[col] !== null && (col === 'year' ? Number(row[col]) >= Number(value) : String(row[col]) >= value)
    })
    const films: Row[] = [
      { released: '2026-09-20', year: 2026 }, { released: '2026-09-19', year: 2026 }, { released: '2027-05-01', year: null },
      { released: null, year: 2025 }, { released: null, year: 2024 }, { released: null, year: 0 }, { released: null, year: null },
    ]
    for (const film of films) {
      expect(settlingFilters(NOW).some((condition) => holds(film, condition)), JSON.stringify(film)).toBe(stillSettling(film, NOW))
    }
  })
})

describe('parseReleaseDate', () => {
  it('keeps a YYYY-MM-DD date', () => expect(parseReleaseDate('1972-03-24')).toBe('1972-03-24'))
  it('drops anything else', () => {
    for (const v of ['', '2026', '24 Mar 1972', null, undefined, 19720324]) expect(parseReleaseDate(v)).toBeNull()
  })
})
