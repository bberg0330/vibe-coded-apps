import { describe, it, expect, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@testing-library/react'
import { RecommendationCard } from './RecommendationCard'
import type { Movie } from '../types'

const movie = (overrides: Partial<Movie> = {}): Movie => ({
  tmdbId: 1, title: 'Fantastic Mr. Fox', year: 2009, posterPath: null, popularity: 1,
  tomatometer: 93, popcornmeter: 79, availability: { streaming: [], rent: [] }, overview: null,
  ...overrides,
})

describe('RecommendationCard', () => {
  it('shows both the critic and audience scores', () => {
    render(<RecommendationCard movie={movie()} />)
    expect(screen.getByTitle('Critic score')).toHaveTextContent('🍅 93%')
    expect(screen.getByTitle('IMDb user rating')).toHaveTextContent('⭐ 79%')
  })

  it('hides a missing score rather than showing a placeholder', () => {
    render(<RecommendationCard movie={movie({ popcornmeter: null })} />)
    expect(screen.getByTitle('Critic score')).toBeInTheDocument()
    expect(screen.queryByTitle('IMDb user rating')).not.toBeInTheDocument()
  })

  it('no longer shows the year', () => {
    render(<RecommendationCard movie={movie()} />)
    expect(screen.queryByText('2009')).not.toBeInTheDocument()
  })
})

describe('RecommendationCard on Plex', () => {
  const plex = { url: 'https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F1', stale: true }

  it('adds a Plex link under the scores; the title still opens the film', async () => {
    const onOpen = vi.fn()
    render(<RecommendationCard movie={movie()} onOpen={onOpen} plex={plex} />)
    expect(screen.getByRole('link', { name: 'Watch Fantastic Mr. Fox on Plex' })).toHaveAttribute('href', plex.url)
    expect(screen.getByText('may be unavailable')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fantastic Mr. Fox' }))
    expect(onOpen).toHaveBeenCalled()
  })

  it('shows no Plex row for a film that is not on Plex', () => {
    render(<RecommendationCard movie={movie()} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
