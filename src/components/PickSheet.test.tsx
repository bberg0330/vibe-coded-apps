import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PickSheet } from './PickSheet'
import type { WatchlistEntry } from '../types'

const entry = (tmdbId: number, title: string, runtimeMin: number | null): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId: 'b', runtimeMin,
  movie: { tmdbId, title, year: 1995, posterPath: null, tomatometer: null, popcornmeter: null },
})
const films = [entry(1, 'Heat', 170), entry(2, 'Short', 80)]
const setup = (overrides: Partial<React.ComponentProps<typeof PickSheet>> = {}) => {
  const props = { films, sourceLabel: 'Brian’s Watchlist', savedBy: () => 'Brian', onWatch: vi.fn(), onClose: vi.fn(), random: () => 0, ...overrides }
  render(<PickSheet {...props} />)
  return props
}

describe('PickSheet', () => {
  it('shows a film with its runtime and who saved it', () => {
    setup()
    expect(screen.getByText('From Brian’s Watchlist · 2 films')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
    expect(screen.getByText('1995 · 2h 50m')).toBeInTheDocument()
    expect(screen.getByText('Saved by Brian')).toBeInTheDocument()
  })

  it('opens on the remembered length and draws only from films that fit it', () => {
    setup({ initialFilter: 'under90' })
    expect(screen.getByRole('button', { name: 'Under 90m' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Short' })).toBeInTheDocument()
  })

  it('reports each length chosen, Show any length included', async () => {
    const onFilterChange = vi.fn()
    setup({ onFilterChange })
    await userEvent.click(screen.getByRole('button', { name: 'Under 90m' }))
    expect(onFilterChange).toHaveBeenLastCalledWith('under90')
    await userEvent.click(screen.getByRole('button', { name: 'Any' }))
    expect(onFilterChange).toHaveBeenLastCalledWith('any')
  })

  it('leans toward the films taste weights up', () => {
    // Heat weighs 3, Short 1: a roll of 0.9 lands on Short only without weights (index 1 of 2).
    setup({ random: () => 0.6, weightOf: (e) => (e.movie.tmdbId === 1 ? 3 : 1) })
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
  })

  it('Pick again moves to a film not yet shown', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: /pick again/i }))
    expect(screen.getByRole('heading', { name: 'Short' })).toBeInTheDocument()
  })

  it('a length chip redraws from the films that fit, starting at Any', async () => {
    setup()
    expect(screen.getByRole('button', { name: 'Any' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Under 90m' }))
    expect(screen.getByRole('heading', { name: 'Short' })).toBeInTheDocument()
  })

  it('says when nothing fits, and Show any length puts Any back', async () => {
    setup({ films: [entry(1, 'Heat', 170)] })
    await userEvent.click(screen.getByRole('button', { name: 'Under 90m' }))
    expect(screen.getByText('Nothing on your services is short enough. Try a longer runtime.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show any length' }))
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
  })

  it('✓ Watch tonight hands back the film', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: '✓ Watch tonight' }))
    expect(props.onWatch).toHaveBeenCalledWith(films[0])
  })
})

describe('PickSheet when the list changes underneath it', () => {
  it('draws another film when the one on show leaves the list, and closes when the list empties', () => {
    const props = { sourceLabel: 'the Watchlist', savedBy: () => 'Brian', onWatch: vi.fn(), onClose: vi.fn(), random: () => 0 }
    const { rerender } = render(<PickSheet {...props} films={films} />)
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
    rerender(<PickSheet {...props} films={[films[1]]} />)
    expect(screen.getByRole('heading', { name: 'Short' })).toBeInTheDocument()
    rerender(<PickSheet {...props} films={[]} watchlistEmpty />)
    expect(props.onClose).toHaveBeenCalled()
  })

  it('says so when nothing on the list streams on your services, without closing', () => {
    const onClose = vi.fn()
    render(<PickSheet films={[]} sourceLabel="the Watchlist" savedBy={() => 'Brian'} onWatch={vi.fn()} onClose={onClose} />)
    expect(screen.getByText('Nothing from the Watchlist is playing on your services right now.')).toBeInTheDocument()
    expect(screen.getByText('From the Watchlist')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('waits while the where-to-watch lookups answer', () => {
    render(<PickSheet films={[]} checking sourceLabel="the Watchlist" savedBy={() => 'Brian'} onWatch={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Checking what’s streaming…')).toBeInTheDocument()
  })
})

describe('PickSheet on Plex', () => {
  it('links the picked film to Plex when it is in a shared library', () => {
    const url = 'https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F1'
    setup({ plex: new Map([[1, { url, stale: false }]]) })
    expect(screen.getByRole('link', { name: 'Watch Heat on Plex' })).toHaveAttribute('href', url)
  })

  it('shows no Plex link for a film that is not on Plex', () => {
    setup({ plex: new Map() })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
