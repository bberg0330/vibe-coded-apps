import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LastWatchedCard } from './LastWatchedCard'

const movie = { tmdbId: 1, title: 'Heat', year: 1995, posterPath: null, tomatometer: 84, popcornmeter: 83 }

describe('LastWatchedCard', () => {
  it('shows the audience score beside the critic score', () => {
    render(<LastWatchedCard movie={{ ...movie, availability: { streaming: [], rent: [] } }} />)
    expect(screen.getByTitle('Critic score')).toHaveTextContent('🍅 84%')
    expect(screen.getByTitle('IMDb user rating')).toHaveTextContent('⭐ 83%')
  })

  it('leaves the audience score out when there is none', () => {
    render(<LastWatchedCard movie={{ ...movie, popcornmeter: null, availability: { streaming: [], rent: [] } }} />)
    expect(screen.queryByTitle('IMDb user rating')).not.toBeInTheDocument()
  })

  it('shows no service badge, even when the film streams', () => {
    const { container } = render(<LastWatchedCard movie={{ ...movie, availability: { streaming: ['netflix'], rent: [] } }} />)
    expect(container.querySelector('.badge')).toBeNull()
    expect(screen.queryByText('Netflix')).not.toBeInTheDocument()
  })
})
