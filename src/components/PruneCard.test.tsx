import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PruneCard } from './PruneCard'
import { ReviewSheet } from './ReviewSheet'
import type { WatchlistEntry } from '../types'

describe('PruneCard', () => {
  it('hides when there is nothing to tidy', () => {
    const { container } = render(<PruneCard watched={0} stale={0} onRemoveWatched={vi.fn()} onReview={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('shows each row with its count and wires the buttons', async () => {
    const onRemoveWatched = vi.fn(); const onReview = vi.fn()
    render(<PruneCard watched={3} stale={5} onRemoveWatched={onRemoveWatched} onReview={onReview} />)
    expect(screen.getByText('3 films you’ve watched')).toBeInTheDocument()
    expect(screen.getByText('5 saved over 6 months ago')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await userEvent.click(screen.getByRole('button', { name: 'Review' }))
    expect(onRemoveWatched).toHaveBeenCalledOnce()
    expect(onReview).toHaveBeenCalledOnce()
  })
  it('shows only the row that has films', () => {
    render(<PruneCard watched={0} stale={1} onRemoveWatched={vi.fn()} onReview={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    expect(screen.getByText('Still want to watch it?')).toBeInTheDocument()
  })
})

const film = (tmdbId: number, title: string): WatchlistEntry => ({
  addedAt: '2026-03-15T12:00:00Z', profileId: 'laura',
  movie: { tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
})

describe('ReviewSheet', () => {
  it('lists each film with Keep and Remove', async () => {
    const onKeep = vi.fn(); const onRemove = vi.fn()
    render(<ReviewSheet films={[film(1, 'Heat'), film(2, 'Ran')]} onKeep={onKeep} onRemove={onRemove} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Saved over 6 months ago' })).toBeInTheDocument()
    expect(screen.getAllByText('Saved Mar 2026')).toHaveLength(2)
    await userEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0])
    await userEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    expect(onKeep).toHaveBeenCalledWith(expect.objectContaining({ movie: expect.objectContaining({ title: 'Heat' }) }))
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ movie: expect.objectContaining({ title: 'Ran' }) }))
  })
  it('closes itself once nothing is left', () => {
    const onClose = vi.fn()
    render(<ReviewSheet films={[]} onKeep={vi.fn()} onRemove={vi.fn()} onClose={onClose} />)
    expect(onClose).toHaveBeenCalled()
  })
})
