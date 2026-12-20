import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RewindYearScreen } from './RewindYearScreen'
import { setNavigation } from '../hooks/useScrollRestoration'
import { whereToWatch } from '../data/providerIds'
import { getRewindYear } from '../api/rewind'
import { getWatchProviders } from '../api/tmdb'
import { watchCount, getSeenBefore } from '../data/history'
import { resetScoresForTests } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'

vi.mock('../api/rewind', () => ({ getRewindYear: vi.fn() }))
vi.mock('../api/tmdb', () => ({ getWatchProviders: vi.fn(), posterUrl: () => null }))
vi.mock('../data/history', () => ({ watchCount: vi.fn(), getSeenBefore: vi.fn() }))
vi.mock('../data/providers', async (orig) => ({ ...(await orig<object>()), getEnabledServices: () => ['netflix'] }))

const film = (tmdbId: number, popularity = 1) =>
  ({ tmdbId, title: `Film ${tmdbId}`, posterPath: null, releaseDate: '2019-05-01', voteAverage: 8, voteCount: 900, popularity })

const props = {
  year: 2019, onBackToRewind: vi.fn(), onOpenFilm: vi.fn(), isOnWatchlist: () => false,
  onToggleWatchlist: vi.fn(), onToggleWatched: vi.fn(), isPending: () => false,
}

beforeEach(() => {
  vi.clearAllMocks()
  // Critic scores 10, 20, 30 for films 1-3, for the critic sort; Rotten Tomatoes for film 1, none on record for 2 and 3,
  // so no row asks /api/rt (which fails if one does).
  resetScoresForTests({ '1': { critic: 10, audience: null, rt: rt(88, 94) }, '2': { critic: 20, audience: null, rt: null }, '3': { critic: 30, audience: null, rt: null } })
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
  resetRtRequestsForTests()
  vi.mocked(getSeenBefore).mockReturnValue([])
  vi.mocked(watchCount).mockImplementation((id) => (id === 2 ? 1 : 0))
  vi.mocked(getWatchProviders).mockImplementation(async (id) =>
    id === 1 ? { streaming: ['netflix'], rent: [] } : id === 2 ? { streaming: [], rent: ['youtube'] } : { streaming: ['hbomax'], rent: [] })
})

afterEach(() => vi.unstubAllGlobals())

const titles = () => screen.getAllByText(/^Film \d$/).map((e) => e.textContent)

describe('whereToWatch', () => {
  it('prefers a service you have, then a rental, else nothing', () => {
    expect(whereToWatch({ streaming: ['hbomax', 'netflix'], rent: ['youtube'] }, ['netflix'])).toBe('Stream · Netflix')
    expect(whereToWatch({ streaming: ['hbomax'], rent: ['appletv_store'] }, ['netflix'])).toBe('Rent · Apple TV')
    expect(whereToWatch({ streaming: ['hbomax'], rent: [] }, ['netflix'])).toBeNull()
  })
})

describe('RewindYearScreen', () => {
  it('opens with the whole list, and Watchable now filters it, counting progress against the whole list either way', async () => {
    vi.mocked(getRewindYear).mockResolvedValue({ films: [film(1), film(2), film(3)], formerIds: [] })
    render(<RewindYearScreen {...props} />)

    // Off on load: every film shows, including one with nowhere to watch (no badge).
    expect(await screen.findByText('Stream · Netflix')).toBeInTheDocument()
    expect(await screen.findByText('Rent · YouTube')).toBeInTheDocument()
    expect(titles()).toEqual(['Film 1', 'Film 2', 'Film 3'])
    expect(screen.getByRole('button', { name: 'Watchable now' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('1 of 3 watched')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Watchable now' }))
    expect(titles()).toEqual(['Film 1', 'Film 2'])
    expect(screen.getByRole('button', { name: '✓ Watchable now' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('1 of 3 watched')).toBeInTheDocument()
  })

  it('keeps watched films in the list, and only lets Rewind undo its own marks', async () => {
    vi.mocked(getRewindYear).mockResolvedValue({ films: [film(1), film(2)], formerIds: [] })
    render(<RewindYearScreen {...props} />)

    const watched = await screen.findByRole('button', { name: 'Film 2 watched' })
    expect(watched).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Mark Film 1 as watched' }))
    expect(props.onToggleWatched).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 1 }), { streaming: ['netflix'], rent: [] })
  })

  it('sorts by the critics blend and popularity, keeping each film\'s rank', async () => {
    vi.mocked(getRewindYear).mockResolvedValue({ films: [film(1, 5), film(2, 9), film(3, 1)], formerIds: [] })
    render(<RewindYearScreen {...props} />)
    await screen.findByText('Film 2')

    await userEvent.click(screen.getByRole('button', { name: 'Sort: Rating ▾' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('radio', { name: 'Critic score' }))
    // Film 1: 88% and 10 blend to 49, ahead of Metacritic-only 30 and 20.
    expect(titles()).toEqual(['Film 1', 'Film 3', 'Film 2'])
    expect(screen.getByLabelText('Number 2')).toBeInTheDocument()
  })

  it('says a year that is not ready unlocks soon', async () => {
    vi.mocked(getRewindYear).mockResolvedValue(null)
    render(<RewindYearScreen {...props} year={1987} />)

    expect(await screen.findByRole('heading', { name: 'Rewind 1987 unlocks soon' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Back to Rewind' }))
    expect(props.onBackToRewind).toHaveBeenCalled()
  })

  it('shows each film\'s Rotten Tomatoes scores like every other card, not Metacritic or IMDb', async () => {
    vi.mocked(getRewindYear).mockResolvedValue({ films: [film(1)], formerIds: [] })
    render(<RewindYearScreen {...props} />)
    await screen.findByText('Film 1')
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 88%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 94%')
    expect(screen.queryByText('⭐')).not.toBeInTheDocument()
  })

  it('going back restores where the list was scrolled, once its films load', async () => {
    vi.mocked(getRewindYear).mockResolvedValue({ films: [film(1), film(2), film(3)], formerIds: [] })
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    sessionStorage.setItem('mn.scroll:rewind-year:2019', '640')
    setNavigation('back')
    render(<RewindYearScreen {...props} />)

    await screen.findByText('Film 1')
    expect(scrollTo).toHaveBeenLastCalledWith(0, 640)
    sessionStorage.clear()
  })
})
