import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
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

  it('fills only the missing half and keeps the stored one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ '666277': { critic: 94, audience: 78 } }) })))
    render(<WatchlistRow entry={entry(60, null)} {...props} />)
    expect(await screen.findByText(/78%/)).toBeInTheDocument()
    expect(screen.getByText(/60%/)).toBeInTheDocument()
  })

  it('still renders when the lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    render(<WatchlistRow entry={entry(null, null)} {...props} />)
    expect(screen.getByText('Past Lives')).toBeInTheDocument()
  })

  it('shows the stored scores without a lookup when it has them', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<WatchlistRow entry={entry(89, 71)} {...props} />)
    expect(screen.getByText(/89%/)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
