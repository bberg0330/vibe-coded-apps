import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PruneCard } from './PruneCard'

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

