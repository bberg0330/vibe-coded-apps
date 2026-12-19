import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HistoryRow } from './HistoryRow'
import { PROFILES } from '../data/profiles'
import { resetScoresForTests } from '../data/scores'
import { rt } from '../data/rtScores.testutil'
import type { DatedWatch } from '../data/history'

const entry = (extra: Partial<DatedWatch>) => ({
  movie: { tmdbId: 1, title: 'Parenthood', posterPath: null, tomatometer: 92, popcornmeter: 71 },
  watchedAt: '2026-09-12T00:00:00Z',
  ...extra,
}) as DatedWatch

const row = (e: DatedWatch) => render(
  <HistoryRow entry={e} count={1} isMenuOpen={false} isDeleting={false} onToggleMenu={() => {}} onDelete={() => {}}
    onChangePick={() => {}} rating={{ me: 'laura', profiles: PROFILES, onRate: () => {} }} />,
)

describe('HistoryRow ratings line', () => {
  it('keeps an invisible copy of a linked line inside the row, so the row keeps its height', () => {
    const { container } = row(entry({ ratings: { laura: 'up' }, pickedBy: 'brian' }))
    const slot = container.querySelector('.history-line-slot')
    expect(slot).toHaveAttribute('aria-hidden', 'true')
    expect(slot).toHaveTextContent('You 👍 · Brian’s pick ✎')
    expect(container.querySelector('.card-main')).toContainElement(slot as HTMLElement)
    expect(screen.getAllByTestId('history-ratings')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Change whose pick, Brian’s pick' })).toBeInTheDocument()
  })

  it('copies the unrated line, Rate it → first, into the slot', () => {
    const { container } = row(entry({ pickedBy: 'brian' }))
    expect(container.querySelector('.history-line-slot')).toHaveTextContent('Rate it → · Brian’s pick ✎')
  })

  it('has no slot when the line has no link and sits inside the row', () => {
    const { container } = row(entry({ ratings: { laura: 'up' } }))
    expect(container.querySelector('.history-line-slot')).toBeNull()
  })
})

describe('HistoryRow Didn’t watch', () => {
  it('reads “You didn’t watch” and still shows the other rating', () => {
    row(entry({ ratings: { laura: 'notWatched', brian: 'up' } }))
    expect(screen.getByTestId('history-ratings')).toHaveTextContent('You didn’t watch · Brian 👍')
  })

  it('reads someone else’s Didn’t watch the same way', () => {
    row(entry({ ratings: { laura: 'up', brian: 'notWatched' } }))
    expect(screen.getByTestId('history-ratings')).toHaveTextContent('You 👍 · Brian didn’t watch')
  })

  it('offers Didn’t watch when rating inline', () => {
    row(entry({}))
    fireEvent.click(screen.getByRole('button', { name: /Rate it/ }))
    expect(screen.getByRole('radio', { name: 'Didn’t watch' })).toBeInTheDocument()
  })
})

describe('HistoryRow scores', () => {
  beforeEach(() => { resetScoresForTests() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('shows today\'s Rotten Tomatoes scores, not the ones stored the night it was watched', () => {
    resetScoresForTests({ '1': { rt: rt(88, 71) } })
    row(entry({}))
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 88%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 71%')
    expect(screen.queryByText(/92%/)).not.toBeInTheDocument()
  })

  it('shows no scores for a film without a Rotten Tomatoes score', () => {
    row(entry({}))
    expect(screen.queryByText(/92%/)).not.toBeInTheDocument()
    expect(screen.queryByTitle('Tomatometer')).not.toBeInTheDocument()
  })
})
