import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WatchAgainSheet } from './WatchAgainSheet'
import type { WatchAgainFilm } from '../data/watchAgain'

const film = (id: number, title: string, allLoved: boolean): WatchAgainFilm => ({
  movie: { tmdbId: id, title, year: 1995, posterPath: null, tomatometer: null, popcornmeter: null },
  lastWatchedAt: new Date(Date.now() - 400 * 86_400_000).toISOString(), allLoved,
})

describe('WatchAgainSheet', () => {
  it('says it is checking while the streaming lookups answer', () => {
    render(<WatchAgainSheet films={null} onOpen={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Checking what’s streaming…')).toBeInTheDocument()
  })

  it('lists films with how long ago and who loved them; a tap opens the film', async () => {
    const onOpen = vi.fn()
    render(<WatchAgainSheet films={[film(1, 'Heat', true), film(2, 'Casino', false)]} onOpen={onOpen} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Watch again' })).toBeInTheDocument()
    expect(screen.getAllByText('1995 · 13 months ago')).toHaveLength(2)
    expect(screen.getByText('Everyone loved it')).toBeInTheDocument()
    expect(screen.getByText('Everyone liked it')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Casino/ }))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 2 }))
  })

  it('shows an empty state with Close when nothing is streamable', async () => {
    const onClose = vi.fn()
    render(<WatchAgainSheet films={[]} onOpen={vi.fn()} onClose={onClose} />)
    expect(screen.getByText('Nothing to watch again')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: 'Close' })[1])
    expect(onClose).toHaveBeenCalled()
  })
})
