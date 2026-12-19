import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MovieCard } from './MovieCard'
import type { Movie } from '../types'
import { resetScoresForTests } from '../data/scores'
import { rt } from '../data/rtScores.testutil'

/** Matches a score element by its visible text (the emoji is aria-hidden and a screen-reader label follows). */
const scoreText = (text: string) => (_: string, el: Element | null) =>
  !!el?.classList.contains('score') && (el.textContent ?? '').startsWith(text)


const movie: Movie = {
  tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: '/p.jpg',
  popularity: 18, tomatometer: 90, popcornmeter: null,
  availability: { streaming: ['netflix', 'hbomax'], rent: [] },
  overview: null,
}

describe('MovieCard', () => {
  beforeEach(() => { resetScoresForTests() })

  it('shows title, year and the Rotten Tomatoes scores', () => {
    resetScoresForTests({ '1585': { rt: rt(90, 82) } })
    render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} />)
    expect(screen.getByText('Rushmore')).toBeInTheDocument()
    expect(screen.getByText('1998')).toBeInTheDocument()
    expect(screen.getByText(scoreText('🍅 90%'))).toBeInTheDocument()
    expect(screen.getByText(scoreText('🍿 82%'))).toBeInTheDocument()
  })

  it('badges every service the film streams on', () => {
    render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} />)
    expect(screen.getByText('Netflix')).toBeInTheDocument()
    expect(screen.getByText('HBO Max')).toBeInTheDocument()
  })

  it('shows no scores for a film without a Rotten Tomatoes score, whatever its other scores', () => {
    resetScoresForTests({ '1585': { critic: 90, audience: 82 } })
    render(<MovieCard movie={{ ...movie, popcornmeter: 82 }} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} />)
    expect(screen.queryByTitle('Tomatometer')).not.toBeInTheDocument()
    expect(screen.queryByText(/%/)).not.toBeInTheDocument()
    expect(screen.queryByText('No critic score')).not.toBeInTheDocument()
  })

  it('opens the film when the card is tapped', async () => {
    const onOpen = vi.fn()
    render(<MovieCard movie={movie} onOpen={onOpen} onToggleWatched={vi.fn()} watched={false} />)

    await userEvent.click(screen.getByRole('button', { name: /^rushmore/i }))
    expect(onOpen).toHaveBeenCalledWith(movie)
  })

  it('logs a watch without opening the film', async () => {
    const onOpen = vi.fn()
    const onToggleWatched = vi.fn()
    render(<MovieCard movie={movie} onOpen={onOpen} onToggleWatched={onToggleWatched} watched={false} />)

    await userEvent.click(screen.getByRole('button', { name: /mark rushmore as watched/i }))

    expect(onToggleWatched).toHaveBeenCalledWith(movie)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('shows the checked state once watched', () => {
    render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched />)
    expect(screen.getByRole('button', { name: /undo watched for rushmore/i }))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('disables the watch button while a save is pending, and ignores a click on it', async () => {
    const onToggleWatched = vi.fn()
    render(
      <MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={onToggleWatched}
        watched={false} pending />,
    )

    const button = screen.getByRole('button', { name: /mark rushmore as watched/i })
    expect(button).toBeDisabled()

    await userEvent.click(button)
    expect(onToggleWatched).not.toHaveBeenCalled()
  })

  it('shows rental storefronts for a rent-tier film', () => {
    render(
      <MovieCard
        movie={{ ...movie, availability: { streaming: [], rent: ['appletv_store', 'youtube'] } }}
        onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} />,
    )
    expect(screen.getByText('Apple TV')).toBeInTheDocument()
    expect(screen.getByText('YouTube')).toBeInTheDocument()
  })

  it('renders the main area as non-interactive when noOpen is set', () => {
    const onOpen = vi.fn()
    render(<MovieCard movie={movie} onOpen={onOpen} onToggleWatched={vi.fn()} watched={false} noOpen />)

    // No tappable "open" target for the title itself; only the watch button remains a button.
    expect(screen.queryByRole('button', { name: /^rushmore/i })).not.toBeInTheDocument()
    expect(screen.getByText('Rushmore')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /mark rushmore as watched/i })).toBeInTheDocument()
  })

  it('still logs a watch when noOpen is set', async () => {
    const onToggleWatched = vi.fn()
    render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={onToggleWatched} watched={false} noOpen />)

    await userEvent.click(screen.getByRole('button', { name: /mark rushmore as watched/i }))
    expect(onToggleWatched).toHaveBeenCalledWith(movie)
  })

  describe('watching tonight', () => {
    it('does not render a clock button', () => {
      render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} />)
      expect(screen.queryByRole('button', { name: /start watching/i })).not.toBeInTheDocument()
    })

    it('shows the watching pill when a label is provided', () => {
      render(
        <MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false}
          watchingLabel="Watching tonight" />,
      )
      expect(screen.getByText('Watching tonight')).toBeInTheDocument()
    })

    it('shows no pill when the label is null', () => {
      render(
        <MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false}
          watchingLabel={null} />,
      )
      expect(screen.queryByText('Watching tonight')).not.toBeInTheDocument()
    })
  })
})

describe('MovieCard where to watch', () => {
  it('says nothing was found once a lookup answered empty', () => {
    const none = { ...movie, availability: { streaming: [], rent: [] } }
    const { rerender } = render(<MovieCard movie={none} watched={false} onToggleWatched={() => {}} />)
    expect(screen.queryByText('No streaming or rental found')).not.toBeInTheDocument()
    rerender(<MovieCard movie={none} watched={false} availabilityChecked onToggleWatched={() => {}} />)
    expect(screen.getByText('No streaming or rental found')).toBeInTheDocument()
  })
})

describe('MovieCard title wrapping', () => {
  it('clamps the title in lists but shows it whole on the film screen', () => {
    const { rerender } = render(<MovieCard movie={movie} watched={false} onToggleWatched={() => {}} />)
    expect(screen.getByText(movie.title)).not.toHaveClass('card-title-full')
    rerender(<MovieCard movie={movie} noOpen watched={false} onToggleWatched={() => {}} />)
    expect(screen.getByText(movie.title)).toHaveClass('card-title', 'card-title-full')
  })
})

describe('MovieCard on Plex', () => {
  const plex = { url: 'https://app.plex.tv/desktop/#!/server/a/details?key=%2Flibrary%2Fmetadata%2F1', stale: false }

  it('leads the badges with a Plex link, and the title still opens the film', async () => {
    const onOpen = vi.fn()
    const { container } = render(<MovieCard movie={movie} onOpen={onOpen} onToggleWatched={vi.fn()} watched={false} plex={plex} />)
    const link = screen.getByRole('link', { name: 'Watch Rushmore on Plex' })
    expect(link).toHaveAttribute('href', plex.url)
    expect(container.querySelector('.badges')?.firstElementChild).toBe(link)
    await userEvent.click(screen.getByRole('button', { name: 'Rushmore' }))
    expect(onOpen).toHaveBeenCalledWith(movie)
  })

  it('says "may be unavailable" when the server has not answered lately', () => {
    render(<MovieCard movie={movie} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} plex={{ ...plex, stale: true }} />)
    expect(screen.getByText('may be unavailable')).toBeInTheDocument()
  })

  it('does not say "No streaming or rental found" for a film that is only on Plex', () => {
    const none = { ...movie, availability: { streaming: [], rent: [] } }
    const { rerender } = render(<MovieCard movie={none} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} availabilityChecked />)
    expect(screen.getByText('No streaming or rental found')).toBeInTheDocument()
    rerender(<MovieCard movie={none} onOpen={vi.fn()} onToggleWatched={vi.fn()} watched={false} availabilityChecked plex={plex} />)
    expect(screen.queryByText('No streaming or rental found')).not.toBeInTheDocument()
  })
})
