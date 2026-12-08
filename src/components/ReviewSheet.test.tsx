import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReviewSheet } from './ReviewSheet'
import type { WatchlistEntry } from '../types'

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
