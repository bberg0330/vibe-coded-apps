import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SwipeSheet } from './SwipeSheet'
import type { WatchlistEntry } from '../types'

const entry = (tmdbId: number, title: string): WatchlistEntry => ({
  addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', runtimeMin: 110,
  movie: { tmdbId, title, year: 1995, posterPath: null, tomatometer: null, popcornmeter: null },
})
const deck = [entry(1, 'Heat'), entry(2, 'Casino'), entry(3, 'Ronin')]
const profiles = [{ id: 'laura', name: 'Laura' }, { id: 'brian', name: 'Brian' }]
const setup = (overrides: Partial<React.ComponentProps<typeof SwipeSheet>> = {}) => {
  const props = { deck, profiles, onWatch: vi.fn(), onPickForUs: vi.fn(), onClose: vi.fn(), ...overrides }
  render(<SwipeSheet {...props} />)
  return props
}
const yes = () => userEvent.click(screen.getByRole('button', { name: /watch it/i }))
const no = () => userEvent.click(screen.getByRole('button', { name: /not tonight/i }))
const next = (name: string) => userEvent.click(screen.getByRole('button', { name: `${name}’s turn` }))

describe('SwipeSheet', () => {
  it('starts with the first profile on the first film', () => {
    setup()
    expect(screen.getByText('Laura · 1 of 3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
    expect(screen.getByText('1995 · 1h 50m')).toBeInTheDocument()
  })

  it('names the film on the ✓ and ✗ buttons for screen readers', () => {
    setup()
    expect(screen.getByRole('button', { name: /watch it, heat/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /not tonight, skip heat/i })).toBeInTheDocument()
  })

  it('passes the phone to the next profile after the last film', async () => {
    setup()
    await yes(); await yes(); await yes()
    expect(screen.getByRole('heading', { name: 'Pass to Brian' })).toBeInTheDocument()
    expect(screen.getByText('Laura’s done. Hand the phone over, no peeking.')).toBeInTheDocument()
    await next('Brian')
    expect(screen.getByText('Brian · 1 of 3')).toBeInTheDocument()
  })

  it('lists films both liked when there are two or more', async () => {
    const props = setup()
    await yes(); await no(); await yes() // Laura: Heat, Ronin
    await next('Brian')
    await yes(); await yes(); await yes() // Brian: all
    expect(screen.getByText('You both liked 2 films. Pick one.')).toBeInTheDocument()
    expect(screen.queryByText('Casino')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /watch tonight, ronin/i }))
    expect(props.onWatch).toHaveBeenCalledWith(deck[2])
  })

  it('shows the one film both liked as tonight’s film', async () => {
    const props = setup()
    await yes(); await no(); await no() // Laura: Heat
    await next('Brian')
    await yes(); await yes(); await no() // Brian: Heat, Casino
    expect(screen.getByText('You both said yes.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '✓ Watch tonight' }))
    expect(props.onWatch).toHaveBeenCalledWith(deck[0])
  })

  it('says no match and offers Pick for us when nothing overlaps', async () => {
    const props = setup()
    await yes(); await no(); await no() // Laura: Heat
    await next('Brian')
    await no(); await yes(); await yes() // Brian: Casino, Ronin
    expect(screen.getByRole('heading', { name: 'No double feature tonight' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /pick for us/i }))
    expect(props.onPickForUs).toHaveBeenCalled()
  })

  it('keeps the deck it started with when the deck prop changes mid-swipe', async () => {
    const { rerender } = render(<SwipeSheet deck={deck} profiles={profiles} onWatch={vi.fn()} onPickForUs={vi.fn()} onClose={vi.fn()} />)
    rerender(<SwipeSheet deck={[entry(9, 'Other'), entry(8, 'Another')]} profiles={profiles} onWatch={vi.fn()} onPickForUs={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Heat' })).toBeInTheDocument()
  })

  it('says it is checking while the deck is unknown, then starts', () => {
    const { rerender } = render(<SwipeSheet deck={null} profiles={profiles} onWatch={vi.fn()} onPickForUs={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Checking what’s streaming…')).toBeInTheDocument()
    rerender(<SwipeSheet deck={deck} profiles={profiles} onWatch={vi.fn()} onPickForUs={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Laura · 1 of 3')).toBeInTheDocument()
  })

  it('says so when fewer than two films are streamable', async () => {
    const props = setup({ deck: [entry(1, 'Heat')] })
    expect(screen.getByText(/too short a lineup to swipe/i)).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Close' })[1])
    expect(props.onClose).toHaveBeenCalled()
  })
})
