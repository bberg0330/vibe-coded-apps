import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RewindRow } from './RewindRow'
import { resetScoresForTests } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'

const base = {
  rank: 3, film: { tmdbId: 496243, title: 'Parasite', year: 2019 }, posterPath: null, where: 'Stream · Max',
  watched: false, onWatchlist: false, onOpen: vi.fn(), onToggleWatchlist: vi.fn(), onToggleWatched: vi.fn(),
}

beforeEach(() => { vi.clearAllMocks(); resetScoresForTests(); resetRtRequestsForTests() })

describe('RewindRow', () => {
  it('shows rank and where to watch, opens the film from its title, and routes its two actions', async () => {
    render(<RewindRow {...base} />)
    expect(screen.getByLabelText('Number 3')).toBeInTheDocument()
    expect(screen.getByText('Stream · Max')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Parasite' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add Parasite to watchlist' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mark Parasite as watched' }))
    expect(base.onOpen).toHaveBeenCalled()
    expect(base.onToggleWatchlist).toHaveBeenCalled()
    expect(base.onToggleWatched).toHaveBeenCalled()
  })

  it('shows the Rotten Tomatoes scores like every other card, not Metacritic or IMDb', () => {
    resetScoresForTests({ '496243': { critic: 96, audience: 85, rt: rt(99, 90) } })
    render(<RewindRow {...base} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 99%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 90%')
    expect(screen.queryByText('⭐')).not.toBeInTheDocument()
    expect(screen.queryByText(/96/)).not.toBeInTheDocument()
  })

  it('stays in the list when watched, and only lets Rewind undo its own marks', () => {
    const { rerender } = render(<RewindRow {...base} watched canUnmark />)
    expect(screen.getByRole('button', { name: 'Parasite watched. Unmark' })).toBeEnabled()
    rerender(<RewindRow {...base} watched canUnmark={false} />)
    expect(screen.getByRole('button', { name: 'Parasite watched' })).toBeDisabled()
  })
})
