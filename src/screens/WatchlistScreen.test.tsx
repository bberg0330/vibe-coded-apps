import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WatchlistScreen, RESTORE_WAIT_MS } from './WatchlistScreen'
import { setNavigation } from '../hooks/useScrollRestoration'
import { saveView, DEFAULT_VIEW } from '../data/watchlistView'
import { getWatchProviders, getMovieGenres } from '../api/tmdb'
import { resetStoreForTests } from '../data/store'
import { PROFILES } from '../data/profiles'
import { emptyStore } from '../types'
import { resetScoresForTests } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'
import type { WatchlistEntry } from '../types'

vi.mock('../api/tmdb', () => ({
  posterUrl: () => null,
  getWatchProviders: vi.fn(async (id: number) => ({ streaming: id === 1 ? ['netflix'] : ['hbomax'], rent: [] })),
  getMovieGenres: vi.fn(async (id: number) => (id === 2 ? ['Comedy'] : ['Drama'])),
}))

const entry = (tmdbId: number, title: string, profileId: string, critic: number | null): WatchlistEntry => ({
  addedAt: `2026-01-0${tmdbId}T00:00:00.000Z`,
  profileId,
  movie: { tmdbId, title, year: 2000 + tmdbId, posterPath: null, tomatometer: critic, popcornmeter: null },
})
// Newest first.
const entries = [entry(3, 'Gamma', 'brian', 60), entry(2, 'Beta', 'laura', null), entry(1, 'Alpha', 'laura', 90)]
const titles = () => screen.queryAllByTestId('watchlist-title').map((n) => n.textContent)

function renderScreen(list = entries) {
  return render(
    <WatchlistScreen
      entries={list}
      profiles={PROFILES}
      profileName={(id) => PROFILES.find((p) => p.id === id)?.name ?? id}
      onMarkWatched={() => {}}
      onRemove={() => {}}
    />,
  )
}

/**
 * /api/rt answering with these films' scores and "no score" for the rest, and /api/omdb with
 * `omdb`'s answers (no answer for the rest); anything else is a 404.
 */
const api = (answers: Record<string, unknown> = {}, omdb: Record<string, unknown> = {}) => vi.fn(async (url: string) => {
  const u = new URL(url, 'http://test')
  if (u.pathname === '/api/omdb') return new Response(JSON.stringify(omdb))
  if (u.pathname !== '/api/rt') return new Response('{}', { status: 404 })
  const ids = u.searchParams.get('ids')!.split(',')
  return new Response(JSON.stringify(Object.fromEntries(ids.map((id) => [id, answers[id] ?? null]))))
})

beforeEach(() => {
  localStorage.clear()
  resetStoreForTests({ ...emptyStore(), enabledServices: ['netflix'] })
  resetScoresForTests()
  resetRtRequestsForTests()
  vi.stubGlobal('fetch', api())
})
afterEach(() => vi.unstubAllGlobals())

describe('WatchlistScreen sort & filter', () => {
  it('starts on Newest added with every film and a plain count', () => {
    renderScreen()
    expect(titles()).toEqual(['Gamma', 'Beta', 'Alpha'])
    expect(screen.getByText('3 films')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sort: Newest added' })).toBeInTheDocument()
  })

  it('sorts from the Sort by sheet, which closes on pick', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Sort: Newest added' }))
    const sheet = screen.getByRole('dialog', { name: 'Sort by' })
    expect(within(sheet).getByRole('radio', { name: /Newest added/ })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(within(sheet).getByRole('radio', { name: /Critic score/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(titles()).toEqual(['Alpha', 'Gamma', 'Beta'])
  })

  it('sorts by the critics blend once Rotten Tomatoes answers', async () => {
    // Beta has no Metacritic score; a 99% Tomatometer (87 on Metacritic's scale) lifts it from last to between Alpha's 90 and Gamma's 60.
    vi.stubGlobal('fetch', api({ 2: rt(99, null) }))
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Sort: Newest added' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Sort by' })).getByRole('radio', { name: /Critic score/ }))
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Beta', 'Gamma']))
  })

  it('sorts by the current Metacritic, not the copy saved when the film was added', async () => {
    // Beta was saved before OMDb answered; its Metacritic is 99 now.
    vi.stubGlobal('fetch', api({}, { 2: { critic: 99, audience: null } }))
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Sort: Newest added' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Sort by' })).getByRole('radio', { name: /Critic score/ }))
    await waitFor(() => expect(titles()).toEqual(['Beta', 'Alpha', 'Gamma']))
  })

  it('filters by who added it, shows "N of M", and clears', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Brian' }))
    expect(titles()).toEqual(['Gamma'])
    expect(screen.getByText(/1 of 3 films/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(titles()).toEqual(['Gamma', 'Beta', 'Alpha'])
  })

  it('filters to films on our services once availability arrives', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'On our services' }))
    await waitFor(() => expect(titles()).toEqual(['Alpha']))
  })

  it('picks one genre from the Genre sheet, listing genres with counts', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Genre ▾' }))
    const sheet = screen.getByRole('dialog', { name: 'Genre' })
    await waitFor(() => expect(within(sheet).getByRole('radio', { name: /Drama · 2/ })).toBeInTheDocument())
    await userEvent.click(within(sheet).getByRole('radio', { name: /Comedy · 1/ }))
    expect(titles()).toEqual(['Beta'])
    expect(screen.getByRole('button', { name: 'Comedy ▾' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('hides films without a critic score', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Has critic score' }))
    expect(titles()).toEqual(['Gamma', 'Alpha'])
  })

  it('says so when nothing matches', async () => {
    renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Brian' }))
    await userEvent.click(screen.getByRole('button', { name: 'Has critic score' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sort: Newest added' }))
    await userEvent.click(screen.getByRole('radio', { name: /Title/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Laura' }))
    await userEvent.click(screen.getByRole('button', { name: 'Genre ▾' }))
    await waitFor(() => screen.getByRole('radio', { name: /Comedy/ }))
    await userEvent.click(screen.getByRole('radio', { name: /Comedy/ }))
    expect(titles()).toEqual([])
    expect(screen.getByText('No films match these filters.')).toBeInTheDocument()
  })

  it('remembers the view on this device', async () => {
    const { unmount } = renderScreen()
    await userEvent.click(screen.getByRole('button', { name: 'Brian' }))
    unmount()
    renderScreen()
    expect(screen.getByRole('button', { name: 'Brian' })).toHaveAttribute('aria-pressed', 'true')
    expect(titles()).toEqual(['Gamma'])
  })

  it('shows the empty state, without controls, when the list is empty', () => {
    renderScreen([])
    expect(screen.getByText(/The marquee is wide open/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Filter' })).not.toBeInTheDocument()
  })

  it('lists without a key to the score emoji: 🍅 and 🍿 explain themselves', () => {
    renderScreen()
    expect(screen.queryByText(/Critics\s*·\s*🍿 Audience/)).not.toBeInTheDocument()
  })
})

describe('WatchlistScreen where to watch', () => {
  it('badges only switched-on services and flags films on none of them', async () => {
    renderScreen()
    // Alpha streams on Netflix (switched on); Beta and Gamma only on HBO Max (off).
    expect(await screen.findByText('Netflix')).toBeInTheDocument()
    expect(screen.queryByText('HBO Max')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('Not on your services')).toHaveLength(2))
  })
})

describe('WatchlistScreen scroll restoration', () => {
  let scrollTo: ReturnType<typeof vi.fn>
  beforeEach(() => {
    scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    sessionStorage.setItem('mn.scroll:watchlist', '500')
    setNavigation('back')
  })
  afterEach(() => { sessionStorage.clear(); vi.mocked(getWatchProviders).mockReset(); vi.mocked(getMovieGenres).mockReset() })

  it('restores at once when the saved view needs nothing that loads', () => {
    renderScreen()
    expect(scrollTo).toHaveBeenLastCalledWith(0, 500)
  })

  it('waits for genres before restoring a genre-filtered list', async () => {
    saveView({ ...DEFAULT_VIEW, genre: 'Drama' })
    let answer!: () => void
    const pending = new Promise<void>((r) => { answer = r })
    vi.mocked(getWatchProviders).mockImplementation(async () => { await pending; return { streaming: [], rent: [] } })
    vi.mocked(getMovieGenres).mockImplementation(async () => { await pending; return ['Drama'] })
    renderScreen()
    expect(scrollTo).not.toHaveBeenCalledWith(0, 500)

    answer()
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 500))
  })

  it('restores anyway once the wait runs out, if a lookup never answers', async () => {
    saveView({ ...DEFAULT_VIEW, genre: 'Drama' })
    vi.mocked(getWatchProviders).mockImplementation(() => new Promise(() => {}))
    vi.mocked(getMovieGenres).mockImplementation(() => new Promise(() => {}))
    renderScreen()
    expect(scrollTo).not.toHaveBeenCalledWith(0, 500)
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 500), { timeout: RESTORE_WAIT_MS + 1000 })
  })

  it('counts a failed OMDb lookup as done, restoring a Critic-sorted list without waiting out the cap', async () => {
    saveView({ ...DEFAULT_VIEW, sort: 'critic' })
    const answers = api()
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new URL(url, 'http://test').pathname === '/api/omdb' ? new Response('down', { status: 500 }) : answers(url)))
    renderScreen()
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 500), { timeout: RESTORE_WAIT_MS - 500 })
  })
})
