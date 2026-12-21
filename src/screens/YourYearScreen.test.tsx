import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { YourYearScreen } from './YourYearScreen'
import { setNavigation } from '../hooks/useScrollRestoration'
import type { Rating, WatchEntry } from '../types'

const profiles = [{ id: 'laura', name: 'Laura' }, { id: 'brian', name: 'Brian' }] as never
let id = 1
const night = (date: string, extra: Partial<WatchEntry> = {}): WatchEntry => ({
  watchedAt: `${date}T20:00:00`,
  movie: { tmdbId: id, title: `Film ${id++}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
  discoveredVia: null, runtimeMin: 120, ...extra,
})
const pick = (date: string, pickedBy: string, ratings: Record<string, Rating>, title?: string) =>
  night(date, { pickedBy, ratings, ...(title ? { movie: { tmdbId: id++, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null } } : {}) })

const history = [
  pick('2026-01-05', 'laura', { laura: 'up', brian: 'up' }, 'Paddington 2'),
  pick('2026-01-12', 'laura', { laura: 'up', brian: 'down' }),
  pick('2026-01-19', 'laura', { laura: 'up', brian: 'up' }),
  night('2026-02-01', { runtimeMin: undefined }),
  night('2025-11-03'),
]

vi.mock('../data/genreCache', () => ({
  cachedGenres: vi.fn(),
  rememberGenres: vi.fn(() => Promise.resolve()),
}))

describe('YourYearScreen', () => {
  describe('Your taste', () => {
    it('shows top genres and the best-liked one once genres are known', async () => {
      const genreCache = await import('../data/genreCache')
      const genres = new Map<number, string[]>()
      const year = [1, 2, 3, 4, 5, 6].map((n) => night(`2024-0${n}-05`, {
        ratings: { laura: 'up', brian: 'up' },
        movie: { tmdbId: 900 + n, title: `T${n}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
      }))
      year.forEach((e, i) => genres.set(e.movie.tmdbId, i < 4 ? ['Comedy'] : ['Drama']))
      vi.mocked(genreCache.cachedGenres).mockImplementation((id: number) => genres.get(id))
      render(<YourYearScreen year={2024} history={year} profiles={profiles} onChangeYear={vi.fn()} />)
      const taste = screen.getByRole('region', { name: 'Your taste' })
      expect(within(taste).getByText('Comedy')).toBeInTheDocument()
      expect(within(taste).getByText('4 films')).toBeInTheDocument()
      expect(within(taste).getByText('Loved most: Comedy')).toBeInTheDocument()
      expect(within(taste).getByText('4 of 4 liked')).toBeInTheDocument()
      expect(genreCache.rememberGenres).toHaveBeenCalled()
    })

    it('is left out while genres are unknown', async () => {
      const genreCache = await import('../data/genreCache')
      vi.mocked(genreCache.cachedGenres).mockReturnValue(undefined)
      render(<YourYearScreen year={2026} history={history} profiles={profiles} onChangeYear={vi.fn()} />)
      expect(screen.queryByRole('region', { name: 'Your taste' })).not.toBeInTheDocument()
    })
  })

  it('shows the year’s stats', () => {
    render(<YourYearScreen year={2026} history={history} profiles={profiles} onChangeYear={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Your 2026' })).toBeInTheDocument()
    expect(screen.getByText('Hours from 3 of 4 films')).toBeInTheDocument()
    const best = screen.getByRole('region', { name: 'Who chose best' })
    expect(within(best).getByText('2 of 3 nights liked')).toBeInTheDocument()
    expect(within(best).getByText('67%')).toBeInTheDocument()
    expect(within(best).getByText('Not enough picks yet')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Longest streak' })).getByText('4 weeks')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /Top-rated film/ })).getByText('Paddington 2')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Busiest month' })).getByText('January · 3 nights')).toBeInTheDocument()
  })

  it('steps to an older year; next is disabled on the newest', async () => {
    const onChangeYear = vi.fn()
    render(<YourYearScreen year={2026} history={history} profiles={profiles} onChangeYear={onChangeYear} />)
    const next = screen.getByRole('button', { name: 'Next year' })
    expect(next).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(next)
    expect(onChangeYear).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Previous year, 2025' }))
    expect(onChangeYear).toHaveBeenCalledWith(2025)
  })

  it('hides Top-rated film when nothing was rated', () => {
    render(<YourYearScreen year={2025} history={history} profiles={profiles} onChangeYear={vi.fn()} />)
    expect(screen.queryByRole('region', { name: /Top-rated film/ })).toBeNull()
  })
})

describe('YourYearScreen scroll restoration', () => {
  afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear() })

  it('going back restores where the screen was scrolled', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    sessionStorage.setItem('mn.scroll:rewind/your/2026', '310')
    setNavigation('back')
    render(<YourYearScreen year={2026} history={[night('2026-03-01')]} profiles={profiles} onChangeYear={vi.fn()} />)
    expect(scrollTo).toHaveBeenLastCalledWith(0, 310)
  })
})
