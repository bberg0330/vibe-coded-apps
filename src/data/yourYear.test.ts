import { describe, it, expect } from 'vitest'
import { recapYears, yearRecap } from './yourYear'
import type { Rating, WatchEntry } from '../types'

const profiles = [{ id: 'laura', name: 'Laura' }, { id: 'brian', name: 'Brian' }] as never
let id = 1
const night = (date: string | null, extra: Partial<WatchEntry> = {}): WatchEntry => ({
  watchedAt: date === null ? null : `${date}T20:00:00`,
  movie: { tmdbId: id++, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
  discoveredVia: null,
  ...extra,
})
const rated = (date: string, pickedBy: string, ratings: Record<string, Rating>) => night(date, { pickedBy, ratings })

describe('recapYears', () => {
  it('lists years with dated nights, newest first, ignoring Seen before', () => {
    expect(recapYears([night('2025-03-01'), night(null), night('2026-01-02'), night('2025-07-01')])).toEqual([2026, 2025])
  })
})

describe('yearRecap', () => {
  it('counts films and hours, leaving unknown runtimes out', () => {
    const r = yearRecap([night('2026-01-01', { runtimeMin: 120 }), night('2026-02-01', { runtimeMin: 90 }), night('2026-03-01'), night('2025-03-01', { runtimeMin: 100 })], 2026, profiles)
    expect(r).toMatchObject({ films: 3, minutes: 210, timedFilms: 2 })
  })

  it('scores pickers by nights everyone liked, once they have 3 rated picks', () => {
    const h = [
      rated('2026-01-01', 'laura', { laura: 'up', brian: 'love' }),
      rated('2026-01-08', 'laura', { laura: 'up', brian: 'down' }),
      rated('2026-01-15', 'laura', { laura: 'up', brian: 'notWatched' }),
      rated('2026-01-22', 'brian', { laura: 'up', brian: 'up' }),
      night('2026-01-29', { pickedBy: 'brian' }), // unrated: doesn't count
    ]
    const [laura, brian] = yearRecap(h, 2026, profiles).pickers
    expect(laura).toEqual({ profileId: 'laura', liked: 2, rated: 3, share: 2 / 3 })
    expect(brian).toEqual({ profileId: 'brian', liked: 1, rated: 1, share: null })
  })

  it('finds the longest run of consecutive weeks, counting it in the year it ends', () => {
    const h = [
      night('2025-12-22'), night('2025-12-29'), night('2026-01-05'), night('2026-01-07'), // Mon-start weeks: 3 in a row
      night('2026-03-02'), night('2026-03-09'),
    ]
    expect(yearRecap(h, 2026, profiles).streak).toEqual({ weeks: 3, from: '2025-12-22T20:00:00', to: '2026-01-07T20:00:00' })
    expect(yearRecap(h, 2025, profiles).streak).toBeNull()
  })

  it('on a streak tie, keeps the later run', () => {
    const h = [night('2026-01-05'), night('2026-01-12'), night('2026-03-02'), night('2026-03-09')]
    expect(yearRecap(h, 2026, profiles).streak?.from).toBe('2026-03-02T20:00:00')
  })

  it('top-rated film is the most 👍 (❤️ counts), all of them on a tie, none when unrated', () => {
    const a = rated('2026-01-01', 'laura', { laura: 'up', brian: 'love' })
    const b = rated('2026-02-01', 'laura', { laura: 'up', brian: 'up' })
    const c = rated('2026-03-01', 'laura', { laura: 'up', brian: 'down' })
    expect(yearRecap([a, b, c], 2026, profiles).topFilms.map((f) => f.entry)).toEqual([a, b])
    expect(yearRecap([night('2026-01-01')], 2026, profiles).topFilms).toEqual([])
  })

  it('busiest month goes to the later month on a tie', () => {
    const h = [night('2026-02-01'), night('2026-02-10'), night('2026-11-01'), night('2026-11-02'), night('2026-05-01')]
    expect(yearRecap(h, 2026, profiles).busiestMonth).toEqual({ month: 10, nights: 2 })
  })
})

describe('yearRecap: top film', () => {
  it('ignores ratings from ids that are not current profiles', () => {
    const a = rated('2026-01-01', 'laura', { laura: 'up', ghost: 'up' } as never)
    const b = rated('2026-02-01', 'laura', { laura: 'up', brian: 'up' })
    expect(yearRecap([a, b], 2026, profiles).topFilms.map((f) => f.entry)).toEqual([b])
  })
})
