import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LastWatchedCard } from './LastWatchedCard'
import { resetScoresForTests } from '../data/scores'
import { rt } from '../data/rtScores.testutil'

const movie = { tmdbId: 1, title: 'Heat', year: 1995, posterPath: null, tomatometer: 84, popcornmeter: 83 }

describe('LastWatchedCard', () => {
  beforeEach(() => { resetScoresForTests({ '1': { rt: rt(84, 83) } }) })

  it('shows the Popcornmeter beside the Tomatometer', () => {
    render(<LastWatchedCard movie={{ ...movie, availability: { streaming: [], rent: [] } }} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 84%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 83%')
  })

  it('leaves out a score Rotten Tomatoes does not have', () => {
    resetScoresForTests({ '1': { rt: rt(84, null) } })
    render(<LastWatchedCard movie={{ ...movie, availability: { streaming: [], rent: [] } }} />)
    expect(screen.queryByTitle('Popcornmeter')).not.toBeInTheDocument()
  })

  it('shows no service badge, even when the film streams', () => {
    render(<LastWatchedCard movie={{ ...movie, availability: { streaming: ['netflix'], rent: [] } }} />)
    expect(screen.queryByText('Netflix')).not.toBeInTheDocument()
  })
})
