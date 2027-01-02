import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchScreen } from './SearchScreen'
import { clearHttpCache } from '../api/http'
import { getRecentlyWatchedBy } from '../data/watching'
import { getRecommendationsFor, peekRecommendations } from '../data/recommendations'
import type { RecommendationWithAttribution } from '../data/recommendations'

vi.mock('../data/watching', () => ({
  getRecentlyWatchedBy: vi.fn(),
}))
vi.mock('../data/recommendations', async () => {
  // Real source-film selection over the mocked watching module; no history mocked, so
  // getRecentlyWatchedBy alone decides it.
  const watching = await import('../data/watching')
  return {
    getRecommendationsFor: vi.fn(),
    peekRecommendations: vi.fn().mockReturnValue(null),
    pickSourceMovie: (id: string) => watching.getRecentlyWatchedBy(id)?.movie ?? null,
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  clearHttpCache()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, status: 200,
    json: async () => ({
      results: [{
        id: 1585, title: 'Rushmore', release_date: '1998-10-09',
        poster_path: null, popularity: 18,
      }],
    }),
  }))
  vi.mocked(getRecentlyWatchedBy).mockReturnValue(null)
  vi.mocked(getRecommendationsFor).mockResolvedValue(null)
})

const noop = () => {}

describe('SearchScreen', () => {
  it('waits for typing to stop before searching (real debounce)', async () => {
    render(<SearchScreen onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    expect(await screen.findByText('Rushmore')).toBeInTheDocument()
    const searches = vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes('search'))
    expect(searches).toHaveLength(1)
  })

  it('shows results for a typed query', async () => {
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    expect(await screen.findByText('Rushmore')).toBeInTheDocument()
  })

  it('opens a tapped result', async () => {
    const onOpenMovie = vi.fn()
    render(<SearchScreen debounceMs={0} onOpenMovie={onOpenMovie} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    // Anchored: an unanchored /rushmore/i also matches the watch button's
    // aria-label ("Mark Rushmore as watched"), which throws "multiple elements found".
    await userEvent.click(await screen.findByRole('button', { name: /^rushmore/i }))
    expect(onOpenMovie).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 1585 }))
  })

  it('logs a watch for a directly searched result', async () => {
    const onToggleWatched = vi.fn()
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={onToggleWatched} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    expect(onToggleWatched).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 1585 }))
  })

  it('reflects the real watch count for a result already in history', async () => {
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 1} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    expect(await screen.findByRole('button', { name: /undo watched for rushmore/i })).toBeInTheDocument()
  })

  it('reports an empty search honestly', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ results: [] }),
    }))
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'zzzz')

    expect(await screen.findByText(/nothing on the bill for/i)).toBeInTheDocument()
  })

  it('offers a retry when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument()
  })

  it('shows setup guidance when the server has no TMDB token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 503, json: async () => ({ error: 'missing_key', which: 'TMDB' }),
    }))
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={noop} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')

    await waitFor(() => {
      expect(screen.getByText(/TMDB_TOKEN/)).toBeInTheDocument()
      expect(screen.queryByText(/VITE_TMDB_TOKEN/)).not.toBeInTheDocument()
    })
  })
})

describe('search text persistence', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('restores a previously typed query on mount', async () => {
    sessionStorage.setItem('mn.searchQuery', 'rushmore')
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)

    expect(screen.getByRole('searchbox')).toHaveValue('rushmore')
  })

  it('saves the query as the user types', async () => {
    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    await userEvent.type(screen.getByRole('searchbox'), 'gladiator')

    expect(sessionStorage.getItem('mn.searchQuery')).toBe('gladiator')
  })
})

describe('search scroll restoration', () => {
  let currentScrollY = 0

  beforeEach(() => {
    sessionStorage.clear()
    currentScrollY = 0
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentScrollY,
    })
    vi.stubGlobal('scrollTo', vi.fn((_x: number, y: number) => {
      // A real browser clamps scrollTo to 0 when the page has no
      // scrollable content yet. An unconditional stub would let this test
      // pass even against the buggy gate this test exists to catch — it
      // must clamp exactly like a real browser to be a real regression guard.
      const hasContent = document.querySelector('.card-main') !== null
      currentScrollY = hasContent ? y : 0
    }))
  })

  // Reproduces the reload bug: SearchScreen starts in `status: 'idle'`, not
  // `'loading'`, so a naive `ready = status !== 'loading'` gate is TRUE at
  // the very first render — before the restored query has even triggered a
  // fetch. The hook would then "restore" against an empty screen (a no-op
  // in jsdom, but a real browser clamps to scrollY 0), and when the search
  // effect flips `status` to `'loading'` moments later, `ready` flips back
  // to `false`, firing the hook's cleanup — which calls `save()` and stamps
  // the now-zero scrollY back over the previously saved position, destroying
  // it before the results ever render.
  it('does not overwrite a saved scroll position while a restored query resolves', async () => {
    sessionStorage.setItem('mn.searchQuery', 'rushmore')
    sessionStorage.setItem('mn.scroll:search', '500')

    render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)

    // While the restored query is in flight, the saved position must stay
    // untouched — no premature restore-then-erase cycle.
    expect(sessionStorage.getItem('mn.scroll:search')).toBe('500')

    // Let the debounced search resolve to `status: 'done'`.
    expect(await screen.findByText('Rushmore')).toBeInTheDocument()

    // Once settled, the hook restores against the now-populated screen and
    // the saved value must still be intact (not clobbered with '0').
    expect(sessionStorage.getItem('mn.scroll:search')).toBe('500')
    expect(currentScrollY).toBe(500)
  })
})

describe('recommendations carousel', () => {
  const recommendedMovie: RecommendationWithAttribution = {
    tmdbId: 999, title: 'Fantastic Mr. Fox', year: 2009, posterPath: null,
    popularity: 20, tomatometer: null, popcornmeter: null,
    availability: { streaming: [], rent: [] },
    overview: null,
    viaActors: [{ tmdbId: 1532, name: 'Bill Murray', character: 'Herman Blume', profilePath: null, order: 0 }],
  }
  const source = { tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null }

  beforeEach(() => {
    sessionStorage.clear()
    vi.mocked(getRecentlyWatchedBy).mockReturnValue({
      startedAt: '2026-01-01T00:00:00.000Z',
      profileId: 'laura',
      movie: source,
      discoveredVia: null,
    })
    vi.mocked(getRecommendationsFor).mockResolvedValue({ source, items: [recommendedMovie] })
    vi.mocked(peekRecommendations).mockReturnValue(null)
  })

  it('draws a list that has already arrived on the first render, before any request answers', () => {
    vi.mocked(getRecommendationsFor).mockReturnValue(new Promise(() => {}))
    vi.mocked(peekRecommendations).mockReturnValue({ source, items: [recommendedMovie] })
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )

    expect(screen.getByText('Fantastic Mr. Fox')).toBeInTheDocument()
    expect(screen.getByText('Because you watched Rushmore')).toBeInTheDocument()
  })

  it.each([
    { outcome: 'a different fresh list', answer: () => Promise.resolve({ source, items: [{ ...recommendedMovie, tmdbId: 9, title: 'Another Film' }] }) },
    { outcome: 'a failed request', answer: () => Promise.reject(new Error('offline')) },
  ])('leaves a row that is already up alone on $outcome', async ({ answer }) => {
    vi.mocked(getRecommendationsFor).mockImplementation(answer)
    vi.mocked(peekRecommendations).mockReturnValue({ source, items: [recommendedMovie] })
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )
    await waitFor(() => expect(getRecommendationsFor).toHaveBeenCalled())
    await act(async () => {})

    expect(screen.getByText('Fantastic Mr. Fox')).toBeInTheDocument()
    expect(screen.queryByText('Another Film')).not.toBeInTheDocument()
  })

  it('renders once the query is empty and a recommendation list resolves', async () => {
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )

    expect(await screen.findByText('Fantastic Mr. Fox')).toBeInTheDocument()
    expect(screen.getByText('Because you watched Rushmore')).toBeInTheDocument()
    expect(screen.getByText('with Bill Murray')).toBeInTheDocument()
    expect(getRecommendationsFor).toHaveBeenCalledWith('laura')
  })

  it('puts the recommendations straight after Last watched, above Up next', async () => {
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
        watchlist={[{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', movie: { tmdbId: 9, title: 'Ronin', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null } }]}
        onMarkWatchlistWatched={vi.fn()} onRemoveFromWatchlist={vi.fn()}
      />,
    )
    await screen.findByText('Fantastic Mr. Fox')
    const order = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(order).toEqual(['Last watched', 'Because you watched Rushmore', 'Up next'])
  })

  it('puts Up next straight after Last watched when there are no recommendations', async () => {
    vi.mocked(getRecommendationsFor).mockResolvedValue(null)
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
        watchlist={[{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', movie: { tmdbId: 9, title: 'Ronin', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null } }]}
        onMarkWatchlistWatched={vi.fn()} onRemoveFromWatchlist={vi.fn()}
      />,
    )
    await screen.findByText('Ronin')
    await waitFor(() => expect(getRecommendationsFor).toHaveBeenCalled())
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Last watched', 'Up next'])
  })

  it('renders each card as a single tap target with no watched button', async () => {
    const onOpenMovie = vi.fn()
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={onOpenMovie} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )
    await screen.findByText('Fantastic Mr. Fox')

    const section = screen.getByRole('region', { name: 'Because you watched Rushmore' })
    expect(within(section).getAllByRole('button')).toHaveLength(1)
    expect(within(section).queryByRole('button', { name: /watched/i })).not.toBeInTheDocument()

    await userEvent.click(within(section).getByRole('button'))
    expect(onOpenMovie).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 999 }))
  })

  it('drops a recommendation from the row once it has been watched', async () => {
    const { rerender } = render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )
    await screen.findByText('Fantastic Mr. Fox')

    rerender(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={(id) => (id === 999 ? 1 : 0)}
        activeProfileId="laura"
      />,
    )

    expect(screen.queryByText('Fantastic Mr. Fox')).not.toBeInTheDocument()
  })

  it('unmounts the carousel entirely (not just hides it) once a query is typed', async () => {
    const { container } = render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )
    await screen.findByText('Fantastic Mr. Fox')

    await userEvent.type(screen.getByRole('searchbox'), 'r')

    expect(screen.queryByText('Fantastic Mr. Fox')).not.toBeInTheDocument()
    expect(container.querySelector('.recommendations')).toBeNull()
  })

  it('remounts the carousel once the query is cleared back to empty', async () => {
    render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )
    await screen.findByText('Fantastic Mr. Fox')

    const input = screen.getByRole('searchbox')
    await userEvent.type(input, 'r')
    expect(screen.queryByText('Fantastic Mr. Fox')).not.toBeInTheDocument()

    await userEvent.clear(input)
    expect(await screen.findByText('Fantastic Mr. Fox')).toBeInTheDocument()
  })

  it('resolves gracefully (no unhandled rejection, no carousel) when getRecommendationsFor rejects', async () => {
    vi.mocked(getRecommendationsFor).mockRejectedValue(new Error('TMDB unreachable'))
    const { container } = render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId="laura"
      />,
    )

    await waitFor(() => {
      expect(container.querySelector('.recommendations')).toBeNull()
    })
    expect(screen.queryByText(/because you watched/i)).not.toBeInTheDocument()
  })

  it('renders no carousel section and never fetches when there is no active profile', async () => {
    const { container } = render(
      <SearchScreen debounceMs={0}
        onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
        activeProfileId={null}
      />,
    )

    await waitFor(() => {
      expect(container.querySelector('.recommendations')).toBeNull()
    })
    expect(getRecommendationsFor).not.toHaveBeenCalled()
    expect(getRecentlyWatchedBy).not.toHaveBeenCalled()
  })
  describe('log mode', () => {
    beforeEach(() => sessionStorage.clear())

    it('shows a "Log a film" title and prompt instead of the logo, and a log-specific placeholder', () => {
      render(<SearchScreen mode="log" onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
      expect(screen.getByRole('heading', { name: 'Log a film' })).toBeInTheDocument()
      expect(screen.getByText(/search any film you’ve seen/i)).toBeInTheDocument()
      expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'Search for a film')
      expect(screen.getByText(/type a title to find a film/i)).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Movie Night' })).not.toBeInTheDocument()
    })

    it('skips Last watched, Up next and recommendations, and does not fetch them', async () => {
      vi.mocked(getRecentlyWatchedBy).mockReturnValue({
        movie: { tmdbId: 7, title: 'Heat', year: 1995, posterPath: null, tomatometer: 84, popcornmeter: 83 },
      } as ReturnType<typeof getRecentlyWatchedBy>)
      render(
        <SearchScreen
          mode="log" activeProfileId="laura"
          onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0}
          watchlist={[{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', movie: { tmdbId: 9, title: 'Ronin', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null } }]}
          onMarkWatchlistWatched={vi.fn()} onRemoveFromWatchlist={vi.fn()}
        />,
      )
      expect(screen.queryByRole('region', { name: 'Last watched' })).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Up next' })).not.toBeInTheDocument()
      expect(getRecommendationsFor).not.toHaveBeenCalled()
    })

    it('still searches and offers ✓ on each result', async () => {
      const onToggleWatched = vi.fn()
      render(<SearchScreen mode="log" debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={onToggleWatched} watchCountFor={() => 0} />)
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
      expect(onToggleWatched).toHaveBeenCalledWith(expect.objectContaining({ tmdbId: 1585 }))
      expect(screen.queryByText(/type a title to find a film/i)).not.toBeInTheDocument()
    })

    it('keeps its own query, apart from the Search tab', async () => {
      const first = render(<SearchScreen debounceMs={0} onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      first.unmount()
      render(<SearchScreen mode="log" onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
      expect(screen.getByRole('searchbox')).toHaveValue('')
    })
  })
})

describe('search results restore', () => {
  const props = { debounceMs: 0, onOpenMovie: vi.fn(), onToggleWatched: vi.fn(), watchCountFor: () => 0 }
  const searchCalls = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes('search')).length
  const saved = (query: string) => JSON.stringify({
    query,
    results: [{ tmdbId: 7, title: 'Saved Film', year: 2000, posterPath: null, popularity: 1, tomatometer: null, popcornmeter: null, availability: { streaming: [], rent: [] }, overview: null, voteAverage: 0, voteCount: 0 }],
  })

  beforeEach(() => sessionStorage.clear())

  it('shows saved results for the same query without searching again', async () => {
    sessionStorage.setItem('mn.searchQuery', 'saved')
    sessionStorage.setItem('mn.searchResults.mn.searchQuery', saved('saved'))
    render(<SearchScreen {...props} />)

    expect(screen.getByText('Saved Film')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(searchCalls()).toBe(0)
  })

  it('searches when the saved results are for a different query', async () => {
    sessionStorage.setItem('mn.searchQuery', 'rushmore')
    sessionStorage.setItem('mn.searchResults.mn.searchQuery', saved('other'))
    render(<SearchScreen {...props} />)

    expect(await screen.findByText('Rushmore')).toBeInTheDocument()
    expect(searchCalls()).toBe(1)
  })

  it('ignores corrupt saved results', async () => {
    sessionStorage.setItem('mn.searchQuery', 'rushmore')
    sessionStorage.setItem('mn.searchResults.mn.searchQuery', '{nope')
    render(<SearchScreen {...props} />)

    expect(await screen.findByText('Rushmore')).toBeInTheDocument()
  })

  it('never saves a newly typed query beside the previous results', async () => {
    render(<SearchScreen {...props} />)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await screen.findByText('Rushmore')
    // The next search never answers, so only the stale-save path could write.
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}))
    await userEvent.type(screen.getByRole('searchbox'), 'x')

    const raw = sessionStorage.getItem('mn.searchResults.mn.searchQuery')
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).query).not.toBe('rushmorex')
  })
})

describe('SearchScreen whose-turn line', () => {
  it('shows the turn message above search, and nothing without one', () => {
    const { unmount } = render(<SearchScreen onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} turnMessage="Brian’s turn to pick" />)
    expect(screen.getByText('Brian’s turn to pick')).toBeInTheDocument()
    unmount()
    render(<SearchScreen onOpenMovie={vi.fn()} onToggleWatched={vi.fn()} watchCountFor={() => 0} />)
    expect(screen.queryByText(/turn to pick/)).toBeNull()
  })
})
