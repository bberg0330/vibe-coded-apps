import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RewindRow } from './RewindRow'
import { ScoresSheetHost } from './ScoresSheet'
import { resetScoresForTests } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'

const base = {
  rank: 3, film: { tmdbId: 496243, title: 'Parasite', year: 2019 }, posterPath: null, where: 'Stream · Max',
  watched: false, onWatchlist: false, onOpen: vi.fn(), onToggleWatchlist: vi.fn(), onToggleWatched: vi.fn(),
}

/** /api/rt answering with these films' scores, and "no score" for any other film it's asked about. */
const rtApi = (answers: Record<string, unknown> = {}) => vi.fn(async (url: string) => {
  const ids = new URL(url, 'http://test').searchParams.get('ids')!.split(',')
  return new Response(JSON.stringify(Object.fromEntries(ids.map((id) => [id, answers[id] ?? null]))))
})

beforeEach(() => { vi.clearAllMocks(); resetScoresForTests(); resetRtRequestsForTests(); vi.stubGlobal('fetch', rtApi()) })
afterEach(() => vi.unstubAllGlobals())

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

  it('asks /api/rt for a film the cache has no answer for, and shows its scores when they come', async () => {
    const fetchMock = rtApi({ '496243': rt(99, 90) })
    vi.stubGlobal('fetch', fetchMock)
    render(<RewindRow {...base} />)
    expect(await screen.findByTitle('Tomatometer')).toHaveTextContent('🍅 99%')
    expect(fetchMock).toHaveBeenCalledWith('/api/rt?ids=496243', expect.anything())
  })

  it('opens the Scores sheet from its scores, not the film', async () => {
    resetScoresForTests({ '496243': { critic: 96, audience: 85, rt: rt(99, 90) } })
    render(<ScoresSheetHost><RewindRow {...base} /></ScoresSheetHost>)
    await userEvent.click(screen.getByRole('button', { name: /all scores for Parasite/ }))
    expect(screen.getByRole('dialog', { name: 'Scores for Parasite' })).toBeInTheDocument()
    expect(base.onOpen).not.toHaveBeenCalled()
  })

  it('stays in the list when watched, and only lets Rewind undo its own marks', () => {
    const { rerender } = render(<RewindRow {...base} watched canUnmark />)
    expect(screen.getByRole('button', { name: 'Parasite watched. Unmark' })).toBeEnabled()
    rerender(<RewindRow {...base} watched canUnmark={false} />)
    expect(screen.getByRole('button', { name: 'Parasite watched' })).toBeDisabled()
  })
})
