import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CastScreen } from './CastScreen'
import { clearHttpCache } from '../api/http'
import type { Movie } from '../types'
import { PROFILES } from '../data/profiles'
import { resetScoresForTests } from '../data/scores'
import { rt } from '../data/rtScores.testutil'

const movie: Movie = {
  tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: null,
  popularity: 18, tomatometer: 90, popcornmeter: null, availability: { streaming: [], rent: [] },
  overview: 'A precocious teenager forms an unlikely bond with a wealthy industrialist.',
}

const movieB: Movie = {
  tmdbId: 9999, title: 'The Life Aquatic', year: 2004, posterPath: null,
  popularity: 12, tomatometer: 56, popcornmeter: null, availability: { streaming: [], rent: [] },
  overview: null,
}

const cast = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1, name: `Actor ${i + 1}`, character: `Role ${i + 1}`,
  profile_path: null, order: i,
}))

const castB = Array.from({ length: 20 }, (_, i) => ({
  id: 1000 + i, name: `Sailor ${i + 1}`, character: `Crew ${i + 1}`,
  profile_path: null, order: i,
}))

beforeEach(() => {
  clearHttpCache()
  resetScoresForTests()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ cast }),
  }))
})

describe('CastScreen', () => {
  describe('Share this film', () => {
    const setNav = (props: { share?: unknown; clipboard?: unknown }) => {
      Object.defineProperty(navigator, 'share', { value: props.share, configurable: true })
      Object.defineProperty(navigator, 'clipboard', { value: props.clipboard, configurable: true })
    }
    afterEach(() => setNav({}))

    it('sends the film’s link through the share sheet', async () => {
      const share = vi.fn().mockResolvedValue(undefined)
      setNav({ share })
      render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Share this film' }))
      expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rushmore', text: 'Rushmore (1998) on Movie Night', url: expect.stringMatching(/#\/movie\/rushmore-1585$/) }))
      expect(screen.getByRole('button', { name: 'Share this film' })).toBeInTheDocument()
    })

    it('copies the link without a share sheet and says so for a moment', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      setNav({ clipboard: { writeText } })
      render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Share this film' }))
      expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#\/movie\/rushmore-1585$/))
      expect(await screen.findByRole('button', { name: '✓ Link copied' })).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Link copied')
    })

    it('says so when the link can’t be copied either', async () => {
      setNav({})
      render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
      await userEvent.click(await screen.findByRole('button', { name: 'Share this film' }))
      expect(await screen.findByRole('button', { name: 'Couldn’t copy the link' })).toBeInTheDocument()
    })
  })

  it('looks up the synopsis when the opener had none (e.g. a watchlist film)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => (/\/movie\/9999(\?|$)/.test(String(url))
        ? { id: 9999, title: 'The Life Aquatic', overview: 'An oceanographer seeks revenge on a shark.' }
        : { cast: castB }),
    })))
    render(<CastScreen movie={movieB} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('An oceanographer seeks revenge on a shark.')).toBeInTheDocument()
  })

  it('shows the movie title', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('Rushmore')).toBeInTheDocument()
  })

  it('shows the synopsis when the movie has one', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('Synopsis')).toBeInTheDocument()
    expect(screen.getByText(movie.overview!)).toBeInTheDocument()
  })

  it('omits the synopsis section when the movie has none', async () => {
    render(<CastScreen movie={movieB} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    await screen.findByText('The Life Aquatic')
    expect(screen.queryByText('Synopsis')).not.toBeInTheDocument()
  })

  it('shows only the first 15 billed actors initially', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('Actor 15')).toBeInTheDocument()
    expect(screen.queryByText('Actor 16')).not.toBeInTheDocument()
  })

  it('reveals the rest on Show all', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    await userEvent.click(await screen.findByRole('button', { name: /show all/i }))
    expect(screen.getByText('Actor 20')).toBeInTheDocument()
  })

  it('opens a tapped actor', async () => {
    const onOpenActor = vi.fn()
    render(<CastScreen movie={movie} onOpenActor={onOpenActor} onToggleWatched={vi.fn()} watchedCount={0} />)

    await userEvent.click(await screen.findByRole('button', { name: /actor 1\b/i }))
    expect(onOpenActor).toHaveBeenCalledWith(expect.objectContaining({ name: 'Actor 1' }))
  })

  it('does not render a dead tap target for the header movie', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    await screen.findByText('Rushmore')

    // The header card has nowhere to navigate to, so its main area must not
    // be a button — only the watch-toggle button should exist for it.
    expect(screen.queryByRole('button', { name: /^rushmore/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /mark rushmore as watched/i })).toBeInTheDocument()
  })

  it('shows every score in a Scores card under the header, and none on the header itself', async () => {
    resetScoresForTests({ '1585': { rt: rt(90, 84), critic: 86, audience: 77 } })
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    const scores = screen.getByRole('region', { name: 'Scores' })
    expect(scores).toHaveTextContent('Tomatometer')
    expect(scores).toHaveTextContent('7.7')
    expect(screen.queryByTitle('Tomatometer')).not.toBeInTheDocument()
    // Directly under the header card, before the synopsis.
    expect(scores.compareDocumentPosition(screen.getByText('Synopsis')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(await screen.findByText('Actor 1')).toBeInTheDocument()
  })

  it('has no Scores card for a film with no Rotten Tomatoes score', async () => {
    resetScoresForTests({ '1585': { rt: null, critic: 86, audience: 77 } })
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('Actor 1')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Scores' })).not.toBeInTheDocument()
  })

  it('lets the movie itself be marked watched', async () => {
    const onToggleWatched = vi.fn()
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={onToggleWatched} watchedCount={0} />)

    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    expect(onToggleWatched).toHaveBeenCalledWith(movie)
  })

  it('offers a retry when credits fail to load', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)

    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('does not show the previous film\'s cast while the next film is loading', async () => {
    const { rerender } = render(
      <CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />,
    )
    expect(await screen.findByText('Actor 1')).toBeInTheDocument()

    // Movie B's fetch stays pending until resolved below, so we can inspect
    // the screen mid-flight — the moment the component holds movie B's props
    // but has not yet received movie B's cast.
    let resolveB!: (value: unknown) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(
      new Promise((resolve) => { resolveB = resolve }),
    ))

    rerender(<CastScreen movie={movieB} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)

    expect(await screen.findByText('Loading cast…')).toBeInTheDocument()
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(3)
    expect(screen.queryByText('Actor 1')).not.toBeInTheDocument()
    expect(screen.queryByText('Actor 20')).not.toBeInTheDocument()

    resolveB({ ok: true, status: 200, json: async () => ({ cast: castB }) })
    expect(await screen.findByText('Sailor 1')).toBeInTheDocument()
  })

  it('resets the Show-all expansion when the film changes', async () => {
    const { rerender } = render(
      <CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />,
    )
    await userEvent.click(await screen.findByRole('button', { name: /show all/i }))
    expect(screen.getByText('Actor 20')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ cast: castB }),
    }))
    rerender(<CastScreen movie={movieB} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)

    expect(await screen.findByText('Sailor 15')).toBeInTheDocument()
    expect(screen.queryByText('Sailor 16')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /show all/i })).toBeInTheDocument()
  })

  it('keeps the movie header visible while a new film\'s cast is loading', async () => {
    const { rerender } = render(
      <CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />,
    )
    expect(await screen.findByText('Rushmore')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))
    rerender(<CastScreen movie={movieB} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)

    expect(await screen.findByText('Loading cast…')).toBeInTheDocument()
    expect(screen.getByText('The Life Aquatic')).toBeInTheDocument()
  })

  it('loads where the film can be watched when it was opened without that (e.g. from a recommendation)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => String(url).includes('/watch/providers')
        ? { results: { US: { flatrate: [{ provider_id: 1899 }, { provider_id: 386 }], rent: [{ provider_id: 2 }] } } }
        : { cast },
    })))
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('HBO Max')).toBeInTheDocument()
    expect(screen.getByText('Peacock')).toBeInTheDocument()
  })
})

describe('CastScreen where to watch', () => {
  it('says nothing was found when the lookup answers with no known service', async () => {
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('No streaming or rental found')).toBeInTheDocument()
  })

  it('stays quiet when the lookup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).includes('watch/providers')) throw new Error('offline')
      return { ok: true, status: 200, json: async () => ({ cast }) }
    }))
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={0} />)
    expect(await screen.findByText('Actor 1')).toBeInTheDocument()
    expect(screen.queryByText('No streaming or rental found')).not.toBeInTheDocument()
  })

  it('offers Didn’t watch for your rating, and tapping it again clears it', async () => {
    const onRate = vi.fn()
    const watch = { watchedAt: null, discoveredVia: null, ratings: { laura: 'notWatched' as const },
      movie: { tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: null, tomatometer: 90, popcornmeter: null } }
    render(<CastScreen movie={movie} onOpenActor={vi.fn()} onToggleWatched={vi.fn()} watchedCount={1}
      yourRating={{ watch, me: 'laura', profiles: PROFILES, onRate }} />)
    const option = await screen.findByRole('radio', { name: 'Didn’t watch' })
    expect(option).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(option)
    expect(onRate).toHaveBeenCalledWith(null)
  })
})
