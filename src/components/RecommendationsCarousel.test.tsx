import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RecommendationsCarousel, reasonFor } from './RecommendationsCarousel'
import type { RecommendationWithAttribution } from '../data/recommendations'

vi.mock('../hooks/usePlexFilms', () => ({ usePlexIds: () => new Map() }))

const actor = { tmdbId: 7, name: 'Bill Murray', character: null, profilePath: null } as unknown as RecommendationWithAttribution['viaActors'][number]
const film = (over: Partial<RecommendationWithAttribution> & { reason?: string | null } = {}) => ({
  tmdbId: 1, title: 'Groundhog Day', year: 1993, posterPath: null, popularity: 1, tomatometer: 90, popcornmeter: 90,
  availability: { streaming: [], rent: [] }, overview: null, viaActors: [actor], ...over,
})

describe('RecommendationsCarousel reasons', () => {
  it('shows the reason it is given', () => {
    render(<RecommendationsCarousel movies={[film({ reason: 'We loved Rushmore with Bill Murray' })]} title="Because" />)
    expect(screen.getByText('We loved Rushmore with Bill Murray')).toBeInTheDocument()
    expect(screen.queryByText('with Bill Murray')).not.toBeInTheDocument()
  })

  it('shows no caption when the reason is null', () => {
    render(<RecommendationsCarousel movies={[film({ reason: null })]} title="Because" />)
    expect(screen.queryByText(/Bill Murray/)).not.toBeInTheDocument()
  })

  it('falls back to the shared cast when no reason was worked out', () => {
    render(<RecommendationsCarousel movies={[film()]} title="Because" />)
    expect(screen.getByText('with Bill Murray')).toBeInTheDocument()
    expect(reasonFor([actor])).toBe('with Bill Murray')
  })
})
