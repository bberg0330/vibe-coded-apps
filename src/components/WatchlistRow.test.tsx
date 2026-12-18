import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { WatchlistRow } from './WatchlistRow'
import { resetScoresForTests } from '../data/scores'
import type { WatchlistEntry } from '../types'

const entry = (tomatometer: number | null, popcornmeter: number | null): WatchlistEntry => ({
  movie: { tmdbId: 666277, title: 'Past Lives', year: 2023, posterPath: null, tomatometer, popcornmeter },
  profileId: 'b', addedAt: new Date().toISOString(),
} as WatchlistEntry)

const props = { addedByName: 'Brian', onMarkWatched: vi.fn(), onRemove: vi.fn() }

beforeEach(() => { resetScoresForTests() })

describe('WatchlistRow scores', () => {
  it('looks up scores the stored entry lacks', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ '666277': { critic: 94, audience: 78 } }) }))
    vi.stubGlobal('fetch', fetchMock)
    render(<WatchlistRow entry={entry(null, null)} {...props} />)
    expect(await screen.findByText(/94%/)).toBeInTheDocument()
    expect(screen.getByText(/78%/)).toBeInTheDocument()
  })

  it('replaces a stale stored critic score with the current one', async () => {
    // Entries added before the Metacritic switch still hold a Rotten Tomatoes
    // number; the film's own screen shows the current score, so the row must too.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ '666277': { critic: 65, audience: 68 } }) })))
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    expect(screen.getByText(/85%/)).toBeInTheDocument() // stored shows until the lookup answers
    expect(await screen.findByText(/65%/)).toBeInTheDocument()
    expect(screen.queryByText(/85%/)).not.toBeInTheDocument()
  })

  it('keeps the stored score when the lookup has no answer', async () => {
    const fetchMock = vi.fn(async () => { throw new Error('offline') })
    vi.stubGlobal('fetch', fetchMock)
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(screen.getByText(/85%/)).toBeInTheDocument()
    expect(screen.getByText(/68%/)).toBeInTheDocument()
  })

  it('drops a stale stored critic score when the lookup says there is none', async () => {
    resetScoresForTests({ '666277': { critic: null, audience: 68 } })
    vi.stubGlobal('fetch', vi.fn())
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    await waitFor(() => expect(screen.queryByText(/85%/)).not.toBeInTheDocument())
    expect(screen.getByText(/68%/)).toBeInTheDocument()
  })

  it('still renders when the lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    render(<WatchlistRow entry={entry(null, null)} {...props} />)
    expect(screen.getByText('Past Lives')).toBeInTheDocument()
  })

  it('uses the cached score without a network call', async () => {
    resetScoresForTests({ '666277': { critic: 65, audience: 68 } })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<WatchlistRow entry={entry(85, 68)} {...props} />)
    expect(await screen.findByText(/65%/)).toBeInTheDocument()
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
