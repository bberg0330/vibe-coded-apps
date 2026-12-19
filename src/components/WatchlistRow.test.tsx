import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WatchlistRow } from './WatchlistRow'
import { resetScoresForTests } from '../data/scores'
import type { WatchlistEntry } from '../types'
import { rt } from '../data/rtScores.testutil'

const entry = (tomatometer: number | null, popcornmeter: number | null): WatchlistEntry => ({
  movie: { tmdbId: 666277, title: 'Past Lives', year: 2023, posterPath: null, tomatometer, popcornmeter },
  profileId: 'b', addedAt: new Date().toISOString(),
} as WatchlistEntry)

const props = { addedByName: 'Brian', onMarkWatched: vi.fn(), onRemove: vi.fn() }

beforeEach(() => { resetScoresForTests() })

describe('WatchlistRow scores', () => {
  it('shows the Rotten Tomatoes scores, not the Metacritic and IMDb ones it stored', () => {
    resetScoresForTests({ '666277': { critic: 65, audience: 68, rt: rt(94, 78) } })
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 94%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 78%')
    expect(screen.queryByText(/85%/)).not.toBeInTheDocument()
  })

  it('shows no scores for a film without a Rotten Tomatoes score', () => {
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    expect(screen.queryByText(/%/)).not.toBeInTheDocument()
  })

  it('makes no score request of its own', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<WatchlistRow entry={entry(null, null)} {...props} />)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('WatchlistRow where to watch', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') })) })

  it('shows up to two service badges, then +N', () => {
    render(<WatchlistRow entry={entry(null, null)} {...props} streaming={['netflix', 'prime', 'hbomax']} />)
    expect(screen.getByText('Netflix')).toBeInTheDocument()
    expect(screen.getByText('Prime Video')).toBeInTheDocument()
    expect(screen.getByText('+1')).toBeInTheDocument()
    expect(screen.queryByText('HBO Max')).not.toBeInTheDocument()
  })

  it('says so when the film is on none of your services', () => {
    render(<WatchlistRow entry={entry(null, null)} {...props} streaming={[]} />)
    expect(screen.getByText('Not on your services')).toBeInTheDocument()
  })

  it('shows nothing while the lookup is unknown', () => {
    render(<WatchlistRow entry={entry(null, null)} {...props} />)
    expect(screen.queryByText('Not on your services')).not.toBeInTheDocument()
  })
})

describe('WatchlistRow on Plex', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') })) })
  const plex = { url: 'https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F1', stale: false }

  it('puts a Plex link badge first, then one service', () => {
    render(<WatchlistRow entry={entry(null, null)} {...props} streaming={['netflix', 'prime']} plex={plex} />)
    const link = screen.getByRole('link', { name: 'Watch Past Lives on Plex' })
    expect(link).toHaveAttribute('href', plex.url)
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByText('Netflix')).toBeInTheDocument()
    expect(screen.getByText('+1')).toBeInTheDocument()
  })

  it('shows the Plex badge even while the TMDB lookup is unknown, and never "Not on your services"', () => {
    const { rerender } = render(<WatchlistRow entry={entry(null, null)} {...props} plex={plex} />)
    expect(screen.getByRole('link', { name: /on plex/i })).toBeInTheDocument()
    rerender(<WatchlistRow entry={entry(null, null)} {...props} streaming={[]} plex={plex} />)
    expect(screen.queryByText('Not on your services')).not.toBeInTheDocument()
  })

  it('says "may be unavailable" when its server could not be reached', () => {
    render(<WatchlistRow entry={entry(null, null)} {...props} plex={{ ...plex, stale: true }} />)
    expect(screen.getByText('may be unavailable')).toBeInTheDocument()
  })

  it('still opens the film from its title', async () => {
    const onOpenMovie = vi.fn()
    render(<WatchlistRow entry={entry(null, null)} {...props} plex={plex} onOpenMovie={onOpenMovie} />)
    screen.getByRole('button', { name: 'Past Lives' }).click()
    expect(onOpenMovie).toHaveBeenCalled()
  })
})
