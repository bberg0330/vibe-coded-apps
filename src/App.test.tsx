import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { clearHttpCache } from './api/http'
import { latestRelease, markReleaseSeen, getSeenRelease, RELEASE_NOTES } from './data/releaseNotes'
import { getHistory, getSeenBefore } from './data/history'
import { getAllWatchingTonight } from './data/watching'
import { seedWatching } from './data/watching.testutil'
import { resetStoreForTests, getStoreSnapshot } from './data/store'
import { applyOp } from '../vite-plugins/store-ops'
import { emptyStore } from './types'
import type { WatchlistEntry } from './types'
import type { Store, StoreOp, Movie, WatchEntry } from './types'
import { hashFor } from './router'
import { ratePastPrompted } from './data/ratings'
import { PROFILES, type ProfileId } from './data/profiles'
import { getActiveProfileId, setActiveProfileId } from './data/activeProfile'
import { setSnapshotBackendForTests, type SavedHousehold } from './data/offlineSnapshot'
import { setOffline } from './data/connection'
import { apiFetch } from './data/session'
import { LIST_RULE } from './data/recommendations'
import { resetRememberedListsForTests, type RememberedList } from './data/rememberedLists'

// The 300ms search debounce is covered in SearchScreen.test.tsx; here it would
// only add ~300ms to every test that types a query, so it is 0 unless a test
// sets it. The two "moves back … without refetching" tests keep the real 300ms:
// they check the fetch count before the debounce fires. With it off they see the
// search screen re-query on Back (8 -> 10 calls), which is a behaviour question
// for a separate change, not something to hide by changing these tests.
const searchDebounce = vi.hoisted(() => ({ ms: 0 }))
vi.mock('./screens/SearchScreen', async (importOriginal) => {
  const real = await importOriginal<typeof import('./screens/SearchScreen')>()
  return { ...real, SearchScreen: (props: React.ComponentProps<typeof real.SearchScreen>) => <real.SearchScreen {...props} debounceMs={searchDebounce.ms} /> }
})

const rushmoreSearchResults = {
  results: [{
    id: 1585, title: 'Rushmore', release_date: '1998-10-09',
    poster_path: null, popularity: 18,
  }],
}

/**
 * A fake server for both endpoints the app calls: TMDB search, and the
 * shared store. Like the real server it keeps its own copy of the store and
 * a revision, so ops sent in parallel each build on the last one. It starts
 * from the client's snapshot (where tests seed it) at the first write.
 */
let serverStore: Store | null = null
function serverApply(op: StoreOp): Store {
  const base = serverStore ?? getStoreSnapshot()
  serverStore = { ...applyOp(base, op), revision: (base.revision ?? 0) + 1 }
  return serverStore
}
function stubAppServer() {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).startsWith('/api/session')) {
      if (init?.method === 'POST') {
        const { passcode } = JSON.parse(String(init.body)) as { passcode: string }
        return passcode === 'popcorn'
          ? { ok: true, status: 200, json: async () => ({ token: 'fresh-token' }) }
          : { ok: false, status: 401, json: async () => ({ error: 'wrong_passcode' }) }
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }
    if (String(url).startsWith('/api/store')) {
      if (init?.method === 'POST') {
        const next = serverApply(JSON.parse(String(init.body)) as StoreOp)
        return { ok: true, status: 200, json: async () => next }
      }
      const current = serverStore ?? getStoreSnapshot()
      return { ok: true, status: 200, json: async () => current }
    }
    return { ok: true, status: 200, json: async () => rushmoreSearchResults }
  }))
}

beforeEach(() => {
  serverStore = null
  searchDebounce.ms = 0
  // Not `location.hash = ''`: that sends a late popstate, which closes a sheet the test has just opened.
  history.replaceState(null, '', '/')
  clearHttpCache()
  resetStoreForTests()
  localStorage.clear()
  sessionStorage.clear()
  // The What's new sheet has its own suite below: everywhere else the current release counts as seen.
  for (const p of PROFILES) markReleaseSeen(p.id, latestRelease()!.id)
  // Most tests are about screens past the passcode gate: start unlocked.
  // The "App - passcode gate" suite clears this to test the gate itself.
  localStorage.setItem('mn.session', 'test-token')
  stubAppServer()
})

/**
 * Renders the app past the "who's watching" gate, exactly as if this
 * device had already confirmed a profile on a previous visit — most tests
 * care about screens beyond the gate, not the gate itself (see the
 * dedicated "App - profile gate" suite below for that).
 */
async function renderApp(profileId: ProfileId = PROFILES[0].id) {
  setActiveProfileId(profileId)
  const utils = render(<App />)
  await screen.findByRole('searchbox')
  return utils
}

// The watch button's label reflects real lifetime watchCount (via MovieCard's
// `watched` prop), not session state — so after a remount with existing
// history it already reads "Undo watched", even though tapping it must
// append (this session hasn't logged it) rather than delete.
async function tapWatchButton() {
  await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
  const button = await screen.findByRole(
    'button',
    { name: /^(mark rushmore as watched|undo watched for rushmore)$/i },
  )
  await userEvent.click(button)
}

/** On Log a film, the ✓ on a film with no history opens the sheet; this picks one of its rows. */
async function chooseWhen(when: 'Tonight' | 'Some time ago') {
  await userEvent.click(await screen.findByRole('radio', { name: when }))
}

describe('App - toggleWatched session scoping', () => {
  it('undoes a same-session tap, removing the entry it just added', async () => {
    await renderApp()
    await tapWatchButton()
    await waitFor(() => expect(getHistory()).toHaveLength(1))

    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(0))
  })

  it(
    'ignores a rapid second tap while the first save is still in flight ' +
    '(reproduces the production bug: two taps landing in the same tick double-logged a watch)',
    async () => {
      await renderApp()
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      const button = await screen.findByRole('button', { name: /mark rushmore as watched/i })

      // fireEvent, not userEvent: userEvent awaits each click to full
      // settlement, which can never reproduce a race. Firing both
      // synchronously, before either's async work resolves, is what
      // actually happened when the button was tapped twice quickly.
      fireEvent.click(button)
      fireEvent.click(button)

      await waitFor(() => expect(getHistory()).toHaveLength(1))
    },
  )

  it(
    'appends rather than deletes when the film was logged in a PREVIOUS session ' +
    '(the exact data-loss bug: logging last year then tapping tonight must not erase last year\'s entry)',
    async () => {
      const { unmount } = await renderApp()
      await tapWatchButton()
      await waitFor(() => expect(getHistory()).toHaveLength(1))

      // Simulate a new session: unmount and remount, which resets the
      // in-session "logged this session" tracking but leaves the shared
      // store's history intact — exactly what happens when the app is
      // reopened later. The profile is still persisted from before, same
      // as a real reopen.
      unmount()
      render(<App />)
      await screen.findByRole('searchbox')

      await tapWatchButton()

      // The critical assertion: two entries, not zero. A previous-session
      // watch must never be silently undone by a later tap.
      await waitFor(() => expect(getHistory()).toHaveLength(2))
    },
  )
})

describe('App startup', () => {
  it('shows a loading state, then the app', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => emptyStore(),
    }))

    render(<App />)
    // No profile persisted yet, so the app past boot is the "who's
    // watching" gate, not the homepage — this only asserts boot finished.
    expect(await screen.findByText(/who's watching\?/i)).toBeInTheDocument()
  })

  it('shows a clear error, NOT an empty history, when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))

    render(<App />)

    expect(await screen.findByText(/can't reach the movie night server/i)).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('shows the home screen without waiting for the shared score cache', async () => {
    const base = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<unknown>
    // /api/scores never answers: the store alone must be enough to draw.
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string, init?: RequestInit) =>
      String(url).startsWith('/api/scores') ? new Promise(() => {}) : base(url, init)))

    await renderApp()

    expect(screen.getByRole('searchbox')).toBeInTheDocument()
  })

  it('retries loading when the retry control is used', async () => {
    const f = vi.fn()
      // The session check goes first and succeeds; the store load then fails once.
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: true }) })
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
      ok: true, status: 200, json: async () => emptyStore(),
    })
    vi.stubGlobal('fetch', f)

    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /try again/i }))

    expect(await screen.findByText(/who's watching\?/i)).toBeInTheDocument()
  })
})

describe('App - URL navigation', () => {
  it('normalizes an empty hash to the root route on first load', async () => {
    await renderApp()
    expect(window.location.hash).toBe('#/')
  })

  it('pushes a hash when navigating to a movie', async () => {
    await renderApp()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /^rushmore/i }))

    expect(window.location.hash).toBe(hashFor({
      kind: 'cast', movie: { tmdbId: 1585, title: 'Rushmore' } as Movie,
    }))
  })

  it('rehydrates a cast screen from a cold hash with no in-memory history', async () => {
    const movieDetails = {
      id: 1585, title: 'Rushmore', release_date: '1998-10-09',
      poster_path: null, popularity: 18,
    }
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/store')) {
        if (init?.method === 'POST') {
          const op = JSON.parse(String(init.body)) as StoreOp
          return { ok: true, status: 200, json: async () => applyOp(getStoreSnapshot(), op) }
        }
        return { ok: true, status: 200, json: async () => getStoreSnapshot() }
      }
      if (String(url).includes('/movie/1585')) {
        return { ok: true, status: 200, json: async () => movieDetails }
      }
      return { ok: true, status: 200, json: async () => rushmoreSearchResults }
    }))
    window.location.hash = '#/movie/rushmore-1585'
    setActiveProfileId(PROFILES[0].id)

    render(<App />)

    expect(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
      .toBeInTheDocument()
    expect(screen.getByRole('button', { name: /back to search/i })).toBeInTheDocument()
  })

  it('falls back to search with a message when rehydration fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
      if (String(url).startsWith('/api/store')) {
        return { ok: true, status: 200, json: async () => getStoreSnapshot() }
      }
      throw new Error('not found')
    }))
    window.location.hash = '#/movie/rushmore-1585'
    setActiveProfileId(PROFILES[0].id)

    render(<App />)

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(await screen.findByText(/couldn't open that link/i)).toBeInTheDocument()
  })

  // Rotten Tomatoes requests are left out: the cards' follow-up asks (src/api/rt.ts) run on a timer of their own.
  const screenFetches = () => (fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => !String(url).includes('/api/rt?')).length

  it('moves back via popstate without refetching an already-visited screen', async () => {
    await renderApp()
    searchDebounce.ms = 300 // see the note on `searchDebounce`
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /^rushmore/i }))
    await screen.findByRole('button', { name: /mark rushmore as watched/i })

    const fetchCallsBeforeBack = screenFetches()
    await userEvent.click(screen.getByRole('button', { name: /back to search/i }))

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    // Going back to a screen already held in memory must not hit the network again.
    // Outlast the search debounce: a remounted search screen must not re-query.
    await new Promise((r) => setTimeout(r, 600))
    expect(screenFetches()).toBe(fetchCallsBeforeBack)
  })

  it('moves back via a raw popstate event, identically to the Back button', async () => {
    await renderApp()
    searchDebounce.ms = 300 // see the note on `searchDebounce`
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /^rushmore/i }))
    await screen.findByRole('button', { name: /mark rushmore as watched/i })

    const fetchCallsBeforeBack = screenFetches()

    // Dispatch the raw browser gesture directly, instead of clicking the
    // on-screen Back button — proving the button is just a thin wrapper
    // around `history.back()` and not a separate code path.
    window.dispatchEvent(new PopStateEvent('popstate', { state: { pointer: 0 } }))

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    // Same outcome as clicking Back: the already-visited search screen is
    // restored from memory, with no extra network round-trip.
    // Outlast the search debounce: a remounted search screen must not re-query.
    await new Promise((r) => setTimeout(r, 600))
    expect(screenFetches()).toBe(fetchCallsBeforeBack)
  })

  it('closes Settings on back rather than navigating the screen stack', async () => {
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: /settings/i }))
    expect(await screen.findByText('Our subscriptions')).toBeInTheDocument()

    window.dispatchEvent(new PopStateEvent('popstate', { state: { pointer: 0 } }))

    expect(screen.queryByText('Our subscriptions')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
  })
})

describe('App - profile gate', () => {
  it('blocks the homepage until a profile is picked and confirmed', async () => {
    render(<App />)

    expect(await screen.findByText(/who's watching\?/i)).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    for (const profile of PROFILES) {
      expect(screen.getByRole('radio', { name: profile.name })).toBeInTheDocument()
    }
  })

  // Continue staying disabled and taps only staging a choice are covered in ProfileGate.test.tsx.
  it('commits the picked profile and reveals the homepage on Continue', async () => {
    render(<App />)
    await screen.findByText(/who's watching\?/i)

    await userEvent.click(screen.getByRole('radio', { name: PROFILES[0].name }))
    await userEvent.click(screen.getByRole('button', { name: /continue/i }))

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(screen.queryByText(/who's watching\?/i)).not.toBeInTheDocument()
    expect(getActiveProfileId()).toBe(PROFILES[0].id)
    expect(screen.getByRole('button', { name: `Watching as ${PROFILES[0].name}. Switch profile` })).toBeInTheDocument()
  })
})

describe('App - profile switcher', () => {
  const avatar = (name: string) => screen.getByRole('button', { name: `Watching as ${name}. Switch profile` })

  it('shows the active profile as an avatar that opens a picker of every profile', async () => {
    await renderApp(PROFILES[0].id)

    expect(avatar(PROFILES[0].name)).toHaveTextContent(PROFILES[0].name[0].toUpperCase())
    await userEvent.click(avatar(PROFILES[0].name))

    const sheet = screen.getByRole('dialog', { name: "Who's watching" })
    for (const profile of PROFILES) {
      expect(within(sheet).getByRole('radio', { name: profile.name })).toBeInTheDocument()
    }
  })

  it('persists a profile switch across a simulated reload', async () => {
    const { unmount } = await renderApp(PROFILES[0].id)

    await userEvent.click(avatar(PROFILES[0].name))
    await userEvent.click(screen.getByRole('radio', { name: PROFILES[1].name }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(avatar(PROFILES[1].name)).toBeInTheDocument()

    // Simulate a fresh app load: unmount and remount, re-reading whatever
    // was persisted to localStorage rather than any in-memory state.
    unmount()
    render(<App />)
    await screen.findByRole('searchbox')

    expect(avatar(PROFILES[1].name)).toBeInTheDocument()
  })
})

describe('write failure', () => {
  it('keeps the server wording when the server answers with an error', async () => {
    const movie = { id: 1585, title: 'Rushmore', release_date: '1998-10-09', poster_path: null, popularity: 18 }
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/store') && init?.method === 'POST') {
        return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
      }
      if (String(url).startsWith('/api/store')) return { ok: true, status: 200, json: async () => emptyStore() }
      return { ok: true, status: 200, json: async () => ({ results: [movie] }) }
    }))

    await renderApp()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))

    expect(await screen.findByText(/is the movie night server still running/i)).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('reverts the watch button and tells the user when the save fails', async () => {
    const movie = {
      id: 1585, title: 'Rushmore', release_date: '1998-10-09',
      poster_path: null, popularity: 18,
    }
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/store') && init?.method === 'POST') {
        throw new Error('offline')
      }
      if (String(url).startsWith('/api/store')) {
        return { ok: true, status: 200, json: async () => emptyStore() }
      }
      return { ok: true, status: 200, json: async () => ({ results: [movie] }) }
    }))

    await renderApp()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))

    expect(await screen.findByText(/you're offline, that wasn't saved/i)).toBeInTheDocument()
    // The button must NOT look logged.
    expect(screen.getByRole('button', { name: /mark rushmore as watched/i }))
      .toHaveAttribute('aria-pressed', 'false')
  })
})

describe('App - cancelWatchingTonight', () => {
  const rushmore: Movie = {
    tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: null, popularity: 18,
    tomatometer: null, popcornmeter: null, availability: { streaming: [], rent: [] },
    overview: null,
  }

  it('removes the Tonight row from HistoryScreen when its cancel control is tapped', async () => {
    await renderApp(PROFILES[0].id)
    // Nothing in the UI starts "watching tonight" any more, so seed an
    // existing entry through the data layer.
    seedWatching(rushmore, PROFILES[0].id, null)
    await waitFor(() => expect(getAllWatchingTonight()).toHaveLength(1))

    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    expect(await screen.findByTestId('tonight-title')).toHaveTextContent('Rushmore')

    await userEvent.click(screen.getByRole('button', { name: /undo watching rushmore tonight/i }))

    await waitFor(() => expect(getAllWatchingTonight()).toHaveLength(0))
    expect(screen.queryByTestId('tonight-title')).not.toBeInTheDocument()
  })

  it('reverts the row and shows an error when the cancel save fails', async () => {
    await renderApp(PROFILES[0].id)
    // Nothing in the UI starts "watching tonight" any more, so seed an
    // existing entry through the data layer.
    seedWatching(rushmore, PROFILES[0].id, null)
    await waitFor(() => expect(getAllWatchingTonight()).toHaveLength(1))

    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    await screen.findByTestId('tonight-title')

    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/store') && init?.method === 'POST') {
        throw new Error('offline')
      }
      return { ok: true, status: 200, json: async () => getStoreSnapshot() }
    }))

    await userEvent.click(screen.getByRole('button', { name: /undo watching rushmore tonight/i }))

    expect(await screen.findByText(/you're offline, that wasn't saved/i)).toBeInTheDocument()
    // The entry must reappear — the cancel did not actually happen.
    expect(await screen.findByTestId('tonight-title')).toHaveTextContent('Rushmore')
    expect(getAllWatchingTonight()).toHaveLength(1)
  })
})

describe('App - passcode gate', () => {
  beforeEach(() => {
    localStorage.removeItem('mn.session')
    setActiveProfileId(PROFILES[0].id)
  })

  it('shows the passcode screen, and loads nothing else, until unlocked', async () => {
    render(<App />)

    expect(await screen.findByText('Enter the passcode')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u))
    expect(urls.some((u) => u.startsWith('/api/store'))).toBe(false)
  })

  it('says so when the passcode is wrong, and stays locked', async () => {
    render(<App />)

    await userEvent.type(await screen.findByLabelText('Passcode'), 'nachos')
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }))

    expect(await screen.findByText("That passcode didn't work. Try again.")).toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('unlocks with the right passcode, keeps the token, and sends it on API calls', async () => {
    render(<App />)

    await userEvent.type(await screen.findByLabelText('Passcode'), 'popcorn{Enter}')

    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(localStorage.getItem('mn.session')).toBe('fresh-token')
    const storeCall = vi.mocked(fetch).mock.calls.find(([u]) => String(u).startsWith('/api/store'))
    expect(new Headers(storeCall?.[1]?.headers).get('Authorization')).toBe('Bearer fresh-token')
  })

  it('drops back to the passcode screen when the server rejects the token', async () => {
    localStorage.setItem('mn.session', 'revoked-token')
    vi.mocked(fetch).mockImplementation(async () => ({ ok: false, status: 401, json: async () => ({}) }) as Response)

    render(<App />)

    expect(await screen.findByText('Enter the passcode')).toBeInTheDocument()
    expect(localStorage.getItem('mn.session')).toBeNull()
  })
})

describe('App - watchlist', () => {
  const onList = () => getStoreSnapshot().watchlist.map((e) => e.movie.tmdbId)

  it('adds a search result to the shared watchlist, attributed to the active profile', async () => {
    await renderApp('brian')
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /add rushmore to watchlist/i }))

    await waitFor(() => expect(onList()).toEqual([1585]))
    expect(getStoreSnapshot().watchlist[0].profileId).toBe('brian')
    expect(await screen.findByRole('button', { name: /remove rushmore from watchlist/i }))
      .toHaveAttribute('aria-pressed', 'true')
  })

  it('tapping the filled bookmark takes it back off the list', async () => {
    await renderApp()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /add rushmore to watchlist/i }))
    await waitFor(() => expect(onList()).toEqual([1585]))

    await userEvent.click(await screen.findByRole('button', { name: /remove rushmore from watchlist/i }))
    await waitFor(() => expect(onList()).toEqual([]))
  })

  it('marking a listed film watched removes it, and undoing the ✓ puts it back as it was', async () => {
    await renderApp('laura')
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /add rushmore to watchlist/i }))
    await waitFor(() => expect(onList()).toEqual([1585]))
    const addedAt = getStoreSnapshot().watchlist[0].addedAt

    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(onList()).toEqual([])

    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(0))
    await waitFor(() => expect(onList()).toEqual([1585]))
    expect(getStoreSnapshot().watchlist[0]).toMatchObject({ addedAt, profileId: 'laura' })
  })

  it('shows Up next on the homescreen and the full list on the Watchlist screen', async () => {
    // Up next only shows with an empty query; earlier tests leave one behind.
    sessionStorage.clear()
    resetStoreForTests({
      ...emptyStore(),
      watchlist: [1, 2, 3].map((id) => ({
        addedAt: `2026-0${id}-01T00:00:00.000Z`,
        profileId: id === 2 ? 'brian' : 'laura',
        movie: { tmdbId: id, title: `Film ${id}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
      })),
    })
    await renderApp()

    const upNext = screen.getByRole('region', { name: 'Up next' })
    // Newest two only.
    expect([...upNext.querySelectorAll('[data-testid="watchlist-title"]')].map((n) => n.textContent))
      .toEqual(['Film 3', 'Film 2'])

    await userEvent.click(screen.getByRole('button', { name: 'See all 3' }))
    expect(window.location.hash).toBe('#/watchlist')
    expect(await screen.findByRole('heading', { name: 'Watchlist' })).toBeInTheDocument()
    expect(screen.getAllByTestId('watchlist-title')).toHaveLength(3)
    expect(screen.getByText(/Added by Brian/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /remove film 1 from watchlist/i }))
    await waitFor(() => expect(screen.getAllByTestId('watchlist-title')).toHaveLength(2))
    expect(getHistory()).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: /mark film 3 as watched/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(screen.getAllByTestId('watchlist-title').map((n) => n.textContent)).toEqual(['Film 2'])
  })

  it('reaches the Watchlist screen from the tab bar, showing the empty state', async () => {
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: 'Watchlist' }))
    expect(await screen.findByText(/The marquee is wide open/)).toBeInTheDocument()
  })
})

describe('App - undo toast', () => {
  const film = (id: number, title: string) =>
    ({ tmdbId: id, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })

  it('offers Undo after × on a watchlist row, and Undo puts it back exactly as it was', async () => {
    resetStoreForTests({
      ...emptyStore(),
      watchlist: [{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'brian', movie: film(7, 'Heat') }],
    })
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: 'Watchlist' }))
    await userEvent.click(await screen.findByRole('button', { name: /remove heat from watchlist/i }))

    expect(await screen.findByRole('status')).toHaveTextContent('Removed Heat')
    await waitFor(() => expect(getStoreSnapshot().watchlist).toHaveLength(0))

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getStoreSnapshot().watchlist).toHaveLength(1))
    expect(getStoreSnapshot().watchlist[0])
      .toMatchObject({ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'brian' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('hides a deleted watch at once but only deletes it once the toast goes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      resetStoreForTests({
        ...emptyStore(),
        history: [{ watchedAt: '2026-02-01T00:00:00.000Z', movie: film(8, 'Heat'), discoveredVia: null }],
      })
      await renderApp()
      await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
      await userEvent.click(await screen.findByRole('button', { name: /menu for heat/i }))
      await userEvent.click(screen.getByRole('button', { name: /delete this watch/i }))

      expect(screen.getByRole('status')).toHaveTextContent('Deleted your Heat watch')
      expect(screen.queryByTestId('history-title')).not.toBeInTheDocument()
      expect(getHistory()).toHaveLength(1)

      await vi.advanceTimersByTimeAsync(5000)
      await waitFor(() => expect(getHistory()).toHaveLength(0))
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('Undo on a deleted watch brings the row back without touching the store', async () => {
    resetStoreForTests({
      ...emptyStore(),
      history: [{ watchedAt: '2026-02-01T00:00:00.000Z', movie: film(8, 'Heat'), discoveredVia: null }],
    })
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    await userEvent.click(await screen.findByRole('button', { name: /menu for heat/i }))
    await userEvent.click(screen.getByRole('button', { name: /delete this watch/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(await screen.findByTestId('history-title')).toHaveTextContent('Heat')
    const posts = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts.map(([, init]) => (JSON.parse(String(init!.body)) as StoreOp).type)).not.toContain('deleteWatch')
  })

  it('a second undoable action commits the first', async () => {
    resetStoreForTests({
      ...emptyStore(),
      history: [
        { watchedAt: '2026-02-01T00:00:00.000Z', movie: film(8, 'Heat'), discoveredVia: null },
        { watchedAt: '2026-02-02T00:00:00.000Z', movie: film(9, 'Ronin'), discoveredVia: null },
      ],
    })
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    await userEvent.click(await screen.findByRole('button', { name: /menu for heat/i }))
    await userEvent.click(screen.getByRole('button', { name: /delete this watch/i }))
    await userEvent.click(screen.getByRole('button', { name: /menu for ronin/i }))
    await userEvent.click(screen.getByRole('button', { name: /delete this watch/i }))

    await waitFor(() => expect(getHistory().map((e) => e.movie.title)).toEqual(['Ronin']))
    expect(screen.getByRole('status')).toHaveTextContent('Deleted your Ronin watch')
  })
})

describe('App - faster navigation', () => {
  const tabs = () => screen.getByRole('navigation', { name: 'Main' })

  it('names where Back goes, on a tab root and on a drill-down', async () => {
    await renderApp()
    expect(screen.queryByRole('button', { name: /^back to/i })).not.toBeInTheDocument() // Search is home

    await userEvent.click(within(tabs()).getByRole('button', { name: 'Watchlist' }))
    await screen.findByText(/The marquee is wide open/)
    expect(screen.getByRole('button', { name: 'Back to Search' })).toHaveTextContent('‹ Search')
  })

  it('tab taps reset history, so Back from a tab goes home and never replays earlier tabs', async () => {
    await renderApp()
    await userEvent.click(within(tabs()).getByRole('button', { name: 'Watchlist' }))
    await screen.findByText(/The marquee is wide open/)
    await userEvent.click(within(tabs()).getByRole('button', { name: 'History' }))
    await userEvent.click(within(tabs()).getByRole('button', { name: 'Rewind' }))
    expect(await screen.findByRole('heading', { name: 'Rewind' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/rewind')

    await userEvent.click(screen.getByRole('button', { name: 'Back to Search' }))
    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
  })

  it('highlights no tab on a film page, and any tab is one tap from there', async () => {
    const movieDetails = { id: 1585, title: 'Rushmore', release_date: '1998-10-09', poster_path: null, popularity: 18 }
    window.location.hash = '#/movie/rushmore-1585'
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
      if (String(url).startsWith('/api/store')) return { ok: true, status: 200, json: async () => getStoreSnapshot() }
      if (String(url).includes('/movie/1585')) return { ok: true, status: 200, json: async () => movieDetails }
      return { ok: true, status: 200, json: async () => ({ results: [] }) }
    }))
    setActiveProfileId(PROFILES[0].id)
    render(<App />)
    await screen.findByRole('button', { name: /mark rushmore as watched/i })
    expect(within(tabs()).queryByRole('button', { current: 'page' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Back to Search' })).toBeInTheDocument()

    await userEvent.click(within(tabs()).getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
  })

  describe('reopening on the last tab', () => {
    const boot = () => {
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
        if (String(url).startsWith('/api/store')) return { ok: true, status: 200, json: async () => getStoreSnapshot() }
        return { ok: true, status: 200, json: async () => ({ results: [] }) }
      }))
      setActiveProfileId(PROFILES[0].id)
      render(<App />)
    }

    it('remembers the tab in use', async () => {
      boot()
      await screen.findByRole('searchbox')
      await userEvent.click(within(tabs()).getByRole('button', { name: 'Watchlist' }))
      await screen.findByRole('heading', { name: 'Watchlist' })
      expect(localStorage.getItem('mn.lastTab')).toBe('watchlist')
    })

    it('opens a launch with no link on the remembered tab, with Search beneath it', async () => {
      localStorage.setItem('mn.lastTab', 'history')
      boot()
      expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument()
      expect(window.location.hash).toBe('#/history')
      expect(history.length).toBeGreaterThan(1)
    })

    it('lets a real link win over the remembered tab', async () => {
      localStorage.setItem('mn.lastTab', 'history')
      window.location.hash = '#/watchlist'
      boot()
      expect(await screen.findByRole('heading', { name: 'Watchlist' })).toBeInTheDocument()
      expect(localStorage.getItem('mn.lastTab')).toBe('watchlist')
    })
  })

  it('still resets the stack when the browser cannot step back, and leaves no stale tab to hijack a later Back', async () => {
    window.location.hash = '#/history/seen-before'
    setActiveProfileId(PROFILES[0].id)
    render(<App />)
    await screen.findByRole('button', { name: 'Back to History' })
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {}) // history.go does nothing: no popstate arrives
    try {
      await userEvent.click(within(tabs()).getByRole('button', { name: 'Watchlist' }))
      await screen.findByText(/The marquee is wide open/)
      expect(go).toHaveBeenCalled()
      expect(window.location.hash).toBe('#/watchlist')
      // A later Back is an ordinary one-step Back, not another tab reset.
      window.dispatchEvent(new PopStateEvent('popstate', { state: { pointer: 0 } }))
      expect(await screen.findByRole('searchbox')).toBeInTheDocument()
    } finally { go.mockRestore() }
  })

  it('tapping the current tab returns to its first screen from deeper in, and does nothing on it', async () => {
    window.location.hash = '#/history/seen-before'
    setActiveProfileId(PROFILES[0].id)
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/history/seen-before'))
    expect(await screen.findByRole('button', { name: 'Back to History' })).toBeInTheDocument()

    await userEvent.click(within(tabs()).getByRole('button', { name: 'History' }))
    await waitFor(() => expect(window.location.hash).toBe('#/history'))
    expect(screen.getByRole('button', { name: 'Back to Search' })).toBeInTheDocument()

    await userEvent.click(within(tabs()).getByRole('button', { name: 'History' })) // first screen: nothing
    expect(window.location.hash).toBe('#/history')
    expect(screen.getByRole('button', { name: 'Back to Search' })).toBeInTheDocument()
  })
})

describe('App - tab bar', () => {
  // Which tab is marked current, and ignoring taps on it, is TabBar.test.tsx's job; this checks the app navigates.
  it('switches screens from the tab bar', async () => {
    await renderApp()
    const tabs = screen.getByRole('navigation', { name: 'Main' })
    await userEvent.click(within(tabs).getByRole('button', { name: 'Watchlist' }))
    await screen.findByText(/The marquee is wide open/)

    await userEvent.click(within(tabs).getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('searchbox')).toBeInTheDocument()
  })

  it('opens Rewind from its tab', async () => {
    await renderApp()
    const tabs = screen.getByRole('navigation', { name: 'Main' })
    await userEvent.click(within(tabs).getByRole('button', { name: 'Rewind' }))
    expect(await screen.findByRole('heading', { name: 'Rewind' })).toBeInTheDocument()
    expect(within(tabs).getByRole('button', { name: 'Rewind' })).toHaveAttribute('aria-current', 'page')
    expect(window.location.hash).toBe('#/rewind')
  })
})

describe('App - one-tap Tonight', () => {
  const film = (id: number, title: string) =>
    ({ tmdbId: id, title, year: 1998, posterPath: null, tomatometer: null, popcornmeter: null })

  async function tapRushmore() {
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
  }

  it('logs tonight at once, with no sheet, and says so in a toast', async () => {
    await renderApp()
    await tapRushmore()

    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(getSeenBefore()).toHaveLength(0)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Tonight’s feature: Rushmore')
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
  })

  it('"Change" opens the sheet with Tonight ticked; Tonight keeps the watch', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))

    const sheet = await screen.findByRole('dialog', { name: 'When did you watch it?' })
    expect(within(sheet).getByRole('radio', { name: 'Tonight' })).toHaveAttribute('aria-checked', 'true')
    expect(within(sheet).getByRole('radio', { name: 'Some time ago' })).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Tonight' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getHistory()).toHaveLength(1)
    expect(getSeenBefore()).toHaveLength(0)
  })

  it('"Some time ago" moves the watch to Seen before, and Undo puts its date back', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    const watchedAt = getHistory()[0].watchedAt
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    await chooseWhen('Some time ago')

    await waitFor(() => expect(getSeenBefore()).toHaveLength(1))
    expect(getHistory()).toHaveLength(0)
    expect(screen.getByRole('status')).toHaveTextContent('Moved Rushmore to Seen before')

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getHistory().map((e) => e.watchedAt)).toEqual([watchedAt]))
    expect(getSeenBefore()).toHaveLength(0)
  })

  it('after a move, a later ✓ logs another watch instead of undoing the Seen before entry', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    await chooseWhen('Some time ago')
    await waitFor(() => expect(getSeenBefore()).toHaveLength(1))

    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))

    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(getSeenBefore()).toHaveLength(1)
  })

  it('Undo of a move puts the "logged tonight" state back, so ✓ undoes tonight\'s log again', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    await chooseWhen('Some time ago')
    await waitFor(() => expect(getSeenBefore()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getHistory()).toHaveLength(1))

    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(0))
    expect(getSeenBefore()).toHaveLength(0)
  })

  it('a stale "Change" (the watch was undone meanwhile) moves nothing and says so', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    // ✓ again undoes the log; that undo shows no toast, so the old one is still up.
    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(0))
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    await chooseWhen('Some time ago')

    expect(await screen.findByText(/isn't in history any more/i)).toBeInTheDocument()
    expect(getSeenBefore()).toHaveLength(0)
    expect(screen.queryByText(/moved rushmore to seen before/i)).not.toBeInTheDocument()
  })

  it('says so, and moves nothing, if the film is already in Seen before', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    // Another device marks it seen before while the sheet is open.
    resetStoreForTests({
      ...getStoreSnapshot(),
      history: [...getStoreSnapshot().history, { watchedAt: null, movie: film(1585, 'Rushmore'), discoveredVia: null }],
    })
    await chooseWhen('Some time ago')

    expect(await screen.findByText(/already in seen before/i)).toBeInTheDocument()
    expect(getHistory()).toHaveLength(1)
    expect(getSeenBefore()).toHaveLength(1)
  })

  it('a second ✓ in the same session still undoes the log', async () => {
    await renderApp()
    await tapRushmore()
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(0))
  })

  it('a ✓ on an Up next film logs tonight at once and takes it off the list', async () => {
    sessionStorage.clear()
    resetStoreForTests({
      ...emptyStore(),
      watchlist: [{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', movie: film(7, 'Heat') }],
    })
    await renderApp()
    await userEvent.click(within(screen.getByRole('region', { name: 'Up next' })).getByRole('button', { name: /mark heat as watched/i }))

    await waitFor(() => expect(getHistory().map((e) => e.movie.title)).toEqual(['Heat']))
    expect(getStoreSnapshot().watchlist).toHaveLength(0)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Tonight’s feature: Heat')
  })

  describe('History ⋯ › Move to Seen before', () => {
    const night = (id: number, title: string, at: string) => ({ watchedAt: at, movie: film(id, title), discoveredVia: null })

    async function openMenuFor(title: RegExp) {
      await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
      await userEvent.click(await screen.findByRole('button', { name: title }))
    }

    it('moves a movie night to Seen before, and Undo restores its date', async () => {
      resetStoreForTests({ ...emptyStore(), history: [night(8, 'Heat', '2026-02-01T20:00:00.000Z')] })
      await renderApp()
      await openMenuFor(/menu for heat/i)
      await userEvent.click(screen.getByRole('button', { name: /move to seen before/i }))

      await waitFor(() => expect(getSeenBefore().map((e) => e.movie.title)).toEqual(['Heat']))
      expect(getHistory()).toHaveLength(0)
      expect(screen.getByRole('status')).toHaveTextContent('Moved Heat to Seen before')

      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      await waitFor(() => expect(getHistory().map((e) => e.watchedAt)).toEqual(['2026-02-01T20:00:00.000Z']))
      expect(getSeenBefore()).toHaveLength(0)
    })

    it('moves only the latest of several watches, and says so', async () => {
      resetStoreForTests({
        ...emptyStore(),
        history: [night(8, 'Heat', '2026-01-01T20:00:00.000Z'), night(8, 'Heat', '2026-02-01T20:00:00.000Z')],
      })
      await renderApp()
      await openMenuFor(/menu for heat/i)
      await userEvent.click(screen.getByRole('button', { name: /move to seen before/i }))

      await waitFor(() => expect(getSeenBefore()).toHaveLength(1))
      expect(getHistory().map((e) => e.watchedAt)).toEqual(['2026-01-01T20:00:00.000Z'])
      expect(screen.getByRole('status')).toHaveTextContent('Moved your latest Heat watch to Seen before')
    })

    it('says so if the film is already in Seen before', async () => {
      resetStoreForTests({
        ...emptyStore(),
        history: [night(8, 'Heat', '2026-02-01T20:00:00.000Z'), { watchedAt: null, movie: film(8, 'Heat'), discoveredVia: null }],
      })
      await renderApp()
      await openMenuFor(/menu for heat/i)
      await userEvent.click(screen.getByRole('button', { name: /move to seen before/i }))

      expect(await screen.findByText(/already in seen before/i)).toBeInTheDocument()
      expect(getHistory()).toHaveLength(1)
    })
  })
})

describe('App - alerts', () => {
  const alert = { id: 7, tmdbId: 1585, title: 'Rushmore', posterPath: null, where: 'Stream · Netflix', createdAt: '2026-11-20T00:00:00.000Z' }

  /** The app's fake server, plus one alert for this profile; clears are recorded. */
  function stubWithAlert() {
    const base = globalThis.fetch as unknown as (url: string, init?: RequestInit) => Promise<unknown>
    const clears: unknown[] = []
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/alerts')) {
        if (init?.method === 'POST') {
          clears.push(JSON.parse(String(init.body)))
          return { ok: true, status: 200, json: async () => ({}) }
        }
        return { ok: true, status: 200, json: async () => ({ alerts: [alert] }) }
      }
      return base(url, init)
    }))
    return clears
  }

  it('"Watch tonight" logs the film and clears the alert, without the "Not tonight?" toast', async () => {
    const clears = stubWithAlert()
    await renderApp()
    await userEvent.click(await screen.findByRole('button', { name: 'Alerts, new' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Watch tonight' }))

    await waitFor(() => expect(getHistory().map((e) => e.movie.tmdbId)).toEqual([1585]))
    await waitFor(() => expect(clears).toEqual([{ profile: PROFILES[0].id, ids: [7] }]))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
  })
})

describe('App - Log a film', () => {
  async function openLogFilm() {
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    await userEvent.click(await screen.findByRole('button', { name: '+ Add a film' }))
  }

  it('opens from History and shows search without the home sections', async () => {
    sessionStorage.clear()
    await openLogFilm()

    expect(window.location.hash).toBe('#/history/log')
    expect(await screen.findByRole('heading', { name: 'Log a film' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'Search for a film')
    expect(screen.getByText(/type a title to find a film/i)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Up next' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^history$/i })).toHaveAttribute('aria-current', 'page')
  })

  it('logs a film that is on no list: search, ✓, Some time ago', async () => {
    sessionStorage.clear()
    await openLogFilm()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    await chooseWhen('Some time ago')

    await waitFor(() => expect(getSeenBefore().map((e) => e.movie.title)).toEqual(['Rushmore']))
    expect(screen.getByRole('status')).toHaveTextContent('Rushmore goes down as seen before')
  })

  describe('the Mark as watched sheet', () => {
    const film = (id: number, title: string) =>
      ({ tmdbId: id, title, year: 1998, posterPath: null, tomatometer: null, popcornmeter: null })

    async function openSheetForRushmore() {
      sessionStorage.clear()
      await openLogFilm()
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
      return screen.findByRole('dialog', { name: 'When did you watch it?' })
    }

    it('asks when for a film with no history, and logs nothing until a row is picked', async () => {
      const sheet = await openSheetForRushmore()

      expect(within(sheet).getByText('Rushmore')).toBeInTheDocument()
      expect(within(sheet).getByRole('radio', { name: 'Tonight' })).toHaveAccessibleDescription(/today's date/i)
      expect(within(sheet).getByRole('radio', { name: 'Tonight' })).toHaveAttribute('aria-checked', 'false')
      expect(within(sheet).getByRole('radio', { name: 'Some time ago' })).toHaveAccessibleDescription(/no date/i)
      expect(getHistory()).toHaveLength(0)
      expect(getSeenBefore()).toHaveLength(0)
    })

    it('closes with no change on Cancel, the scrim and Escape', async () => {
      await openSheetForRushmore()
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: /mark rushmore as watched/i }))
      await userEvent.click(screen.getByRole('button', { name: 'Close When did you watch it?' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: /mark rushmore as watched/i }))
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      expect(getHistory()).toHaveLength(0)
      expect(getSeenBefore()).toHaveLength(0)
    })

    it('closes on browser Back instead of leaving the sheet over another screen', async () => {
      await openSheetForRushmore()
      window.dispatchEvent(new PopStateEvent('popstate', { state: { pointer: 1 } }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(window.location.hash).toBe('#/history/log')
      expect(getHistory()).toHaveLength(0)
    })

    it('Tonight logs a dated movie night and closes the sheet, with no toast to second-guess it', async () => {
      await openSheetForRushmore()
      await chooseWhen('Tonight')

      await waitFor(() => expect(getHistory()).toHaveLength(1))
      expect(getSeenBefore()).toHaveLength(0)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('Some time ago saves an undated "Seen before" entry and offers Undo', async () => {
      await openSheetForRushmore()
      await chooseWhen('Some time ago')

      await waitFor(() => expect(getSeenBefore()).toHaveLength(1))
      expect(getHistory()).toHaveLength(0)
      expect(screen.getByRole('status')).toHaveTextContent('Rushmore goes down as seen before')

      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      await waitFor(() => expect(getSeenBefore()).toHaveLength(0))
      // Back to a film with no history: ✓ asks again.
      await userEvent.click(screen.getByRole('button', { name: /mark rushmore as watched/i }))
      expect(await screen.findByRole('dialog', { name: 'When did you watch it?' })).toBeInTheDocument()
    })

    it('a ✓ after "Some time ago" in the same session undoes it, with no sheet', async () => {
      await openSheetForRushmore()
      await chooseWhen('Some time ago')
      await waitFor(() => expect(getSeenBefore()).toHaveLength(1))

      await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
      await waitFor(() => expect(getSeenBefore()).toHaveLength(0))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('skips the sheet for a film already in history and logs another watch tonight', async () => {
      resetStoreForTests({
        ...emptyStore(),
        history: [{ watchedAt: '2026-02-01T00:00:00.000Z', movie: film(1585, 'Rushmore'), discoveredVia: null }],
      })
      sessionStorage.clear()
      await openLogFilm()
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))

      await waitFor(() => expect(getHistory()).toHaveLength(2))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('Some time ago takes a listed film off the watchlist, and Undo puts it back as it was', async () => {
      resetStoreForTests({
        ...emptyStore(),
        watchlist: [{ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura', movie: film(1585, 'Rushmore') }],
      })
      await renderApp('laura')
      await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
      await userEvent.click(await screen.findByRole('button', { name: '+ Add a film' }))
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
      await chooseWhen('Some time ago')
      await waitFor(() => expect(getSeenBefore()).toHaveLength(1))
      expect(getStoreSnapshot().watchlist).toHaveLength(0)

      await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
      await waitFor(() => expect(getSeenBefore()).toHaveLength(0))
      await waitFor(() => expect(getStoreSnapshot().watchlist).toHaveLength(1))
      expect(getStoreSnapshot().watchlist[0]).toMatchObject({ addedAt: '2026-01-01T00:00:00.000Z', profileId: 'laura' })
    })

    it('says so, and changes nothing, if the film landed in history before "Some time ago" was picked', async () => {
      await openSheetForRushmore()
      // Another device logs it while the sheet is open.
      resetStoreForTests({
        ...emptyStore(),
        history: [{ watchedAt: '2026-02-01T00:00:00.000Z', movie: film(1585, 'Rushmore'), discoveredVia: null }],
      })
      await chooseWhen('Some time ago')

      expect(await screen.findByText(/already in your history/i)).toBeInTheDocument()
      expect(getSeenBefore()).toHaveLength(0)
      expect(getHistory()).toHaveLength(1)
    })

    it('reverts and says so when saving "Some time ago" fails', async () => {
      sessionStorage.clear()
      await openLogFilm()
      vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (String(url).startsWith('/api/store') && init?.method === 'POST') throw new Error('offline')
        if (String(url).startsWith('/api/store')) return { ok: true, status: 200, json: async () => emptyStore() }
        return { ok: true, status: 200, json: async () => rushmoreSearchResults }
      }))
      await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
      await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
      await chooseWhen('Some time ago')

      expect(await screen.findByText(/you're offline, that wasn't saved/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /mark rushmore as watched/i })).toHaveAttribute('aria-pressed', 'false')
      expect(getSeenBefore()).toHaveLength(0)
    })
  })

  it('does not share a query with the Search tab', async () => {
    sessionStorage.clear()
    await renderApp()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(screen.getByRole('button', { name: /^history$/i }))
    await userEvent.click(await screen.findByRole('button', { name: '+ Add a film' }))

    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('reopens from its link', async () => {
    window.location.hash = '#/history/log'
    await renderApp()
    expect(await screen.findByRole('heading', { name: 'Log a film' })).toBeInTheDocument()
  })
})

describe('App - What\u2019s new', () => {
  const release = latestRelease()!
  const seedHousehold = () => {
    const snapshot = getStoreSnapshot()
    resetStoreForTests({
      ...snapshot,
      watchlist: [{ movie: { tmdbId: 1585, title: 'Rushmore', year: 1998, posterPath: null, tomatometer: null, popcornmeter: null }, profileId: PROFILES[0].id, addedAt: new Date().toISOString() } as WatchlistEntry],
    })
  }
  beforeEach(() => { localStorage.removeItem(`mn.whatsNewSeen.${PROFILES[0].id}`) })

  it('shows once for a household with data, then not again after a reload', async () => {
    seedHousehold()
    const first = await renderApp()
    expect(await screen.findByRole('dialog', { name: release.title })).toBeInTheDocument()
    expect(getSeenRelease(PROFILES[0].id)).toBe(release.id) // marked as it opens
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    first.unmount()

    await renderApp()
    expect(screen.queryByRole('dialog', { name: release.title })).not.toBeInTheDocument()
  })

  it('is marked as seen without showing for a household with nothing logged or saved yet', async () => {
    await renderApp()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getSeenRelease(PROFILES[0].id)).toBe(release.id)
  })

  it('is per profile: another profile on the same device still sees it', async () => {
    seedHousehold()
    markReleaseSeen(PROFILES[0].id, release.id) // the first profile has seen it
    localStorage.removeItem(`mn.whatsNewSeen.${PROFILES[1].id}`)
    await renderApp(PROFILES[1].id)
    expect(await screen.findByRole('dialog', { name: release.title })).toBeInTheDocument()
  })

  it('reopens from Settings, and Back closes it without leaving the screen', async () => {
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
    await userEvent.click(screen.getByRole('button', { name: /what.s new/i }))
    expect(await screen.findByRole('dialog', { name: 'Now showing: everything new' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Our subscriptions' })).not.toBeInTheDocument()

    window.dispatchEvent(new PopStateEvent('popstate', { state: { pointer: 0 } }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/')
  })

  it('returns focus to the Settings button when What\u2019s new, opened from Settings, closes', async () => {
    await renderApp()
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }))
    await userEvent.click(screen.getByRole('button', { name: /what.s new/i }))
    await screen.findByRole('dialog', { name: 'Now showing: everything new' })
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus())
  })

  it('catches up a profile that is several releases behind, and Show more lists the rest in the same sheet', async () => {
    seedHousehold()
    markReleaseSeen(PROFILES[0].id, RELEASE_NOTES[RELEASE_NOTES.length - 1].id) // seen only the oldest
    await renderApp()
    const dialog = await screen.findByRole('dialog', { name: 'Now showing: what you missed' })
    expect(getSeenRelease(PROFILES[0].id)).toBe(release.id)
    expect(within(dialog).getAllByRole('heading', { level: 3 })).toHaveLength(3)
    await userEvent.click(within(dialog).getByRole('button', { name: /^Show \d+ more$/ }))
    expect(screen.getByRole('dialog', { name: 'Now showing: what you missed' })).toBe(dialog)
    expect(within(dialog).getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(3)
    expect(screen.queryByRole('dialog', { name: 'Our subscriptions' })).not.toBeInTheDocument()
  })

  it('shows only the latest release to a profile that has never seen one', async () => {
    seedHousehold()
    await renderApp()
    expect(await screen.findByRole('dialog', { name: release.title })).toBeInTheDocument()
  })

  it('waits for home: a cold-loaded film page does not get it until Search is shown', async () => {
    seedHousehold()
    window.location.hash = '#/history'
    setActiveProfileId(PROFILES[0].id)
    render(<App />)
    await screen.findByRole('navigation', { name: 'Main' })
    expect(screen.queryByRole('dialog', { name: release.title })).not.toBeInTheDocument()
    expect(getSeenRelease(PROFILES[0].id)).toBeNull()
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: 'Search' }))
    expect(await screen.findByRole('dialog', { name: release.title })).toBeInTheDocument()
  })
})

describe('App - ratings and whose pick', () => {
  const heat = { tmdbId: 949, title: 'Heat', year: 1995, posterPath: null, tomatometer: null, popcornmeter: null }
  const [laura, brian] = PROFILES
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
  const seed = (history: WatchEntry[]) => resetStoreForTests({ ...getStoreSnapshot(), history })

  it('a ✓ records the tapper as the picker, and Change can hand it to someone else', async () => {
    await renderApp(laura.id)
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(getHistory()[0].pickedBy).toBe(laura.id)
    expect(screen.getByRole('status')).toHaveTextContent('Tonight’s feature: Rushmore · your pick')

    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    const sheet = await screen.findByRole('dialog', { name: 'When did you watch it?' })
    expect(within(sheet).getByRole('radio', { name: laura.name })).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(within(sheet).getByRole('radio', { name: brian.name }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBe(brian.id))
    expect(within(sheet).getByRole('radio', { name: brian.name })).toHaveAttribute('aria-checked', 'true')
  })

  it('a film logged on Log a film is not a pick, and keeps the rating given in the sheet', async () => {
    window.location.hash = '#/history/log'
    setActiveProfileId(laura.id)
    render(<App />)
    await userEvent.type(await screen.findByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    await userEvent.click(await screen.findByRole('radio', { name: 'Loved it' }))
    await chooseWhen('Tonight')
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(getHistory()[0].pickedBy).toBeUndefined()
    expect(getHistory()[0].ratings).toEqual({ [laura.id]: 'love' })
  })

  it('asks "How was movie night?" on open, saves a tap, then reveals the other rating', async () => {
    seed([{ watchedAt: hoursAgo(5), movie: heat, discoveredVia: null, pickedBy: laura.id, ratings: { [brian.id]: 'up' } }])
    await renderApp(laura.id)
    const sheet = await screen.findByRole('dialog', { name: 'How was movie night?' })
    expect(within(sheet).getByText('Heat')).toBeInTheDocument()
    expect(within(sheet).queryByText(/Brian: /)).not.toBeInTheDocument()

    await userEvent.click(within(sheet).getByRole('radio', { name: 'Loved it' }))
    await waitFor(() => expect(getHistory()[0].ratings?.[laura.id]).toBe('love'))
    expect(within(sheet).getByText(`${brian.name}: 👍 Liked it`)).toBeInTheDocument()
  })

  it('Skip never asks about those films again, for this profile only', async () => {
    seed([{ watchedAt: hoursAgo(5), movie: heat, discoveredVia: null, pickedBy: laura.id }])
    await renderApp(laura.id)
    const sheet = await screen.findByRole('dialog', { name: 'How was movie night?' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(getHistory()[0].ratingPromptDone).toEqual([laura.id]))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not ask while the film is still on, or about watches with no pick', async () => {
    seed([
      { watchedAt: hoursAgo(0.5), movie: heat, discoveredVia: null, pickedBy: laura.id, runtimeMin: 170 },
      { watchedAt: hoursAgo(5), movie: { ...heat, tmdbId: 1, title: 'Old' }, discoveredVia: null },
    ])
    await renderApp(laura.id)
    expect(screen.queryByRole('dialog', { name: 'How was movie night?' })).not.toBeInTheDocument()
  })

  it('History: "Rate it →" opens a picker on the row, and a rating shows in the summary', async () => {
    seed([{ watchedAt: hoursAgo(50), movie: heat, discoveredVia: null, ratingPromptDone: [laura.id], pickedBy: brian.id }])
    window.location.hash = '#/history'
    setActiveProfileId(laura.id)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /^Rate it →\s*Heat$/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    await waitFor(() => expect(screen.getByTestId('history-ratings')).toHaveTextContent(`You 👍 · ${brian.name}’s pick`))
  })

  it('History: tapping the pick changes it, with an Undo toast that puts it back', async () => {
    seed([{ watchedAt: hoursAgo(50), movie: heat, discoveredVia: null, ratingPromptDone: [laura.id], pickedBy: brian.id, ratings: { [laura.id]: 'up' } }])
    window.location.hash = '#/history'
    setActiveProfileId(laura.id)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: `Change whose pick, ${brian.name}’s pick` }))
    expect(screen.getByText('Saves straight away. Changes Whose turn? and Your year.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: laura.name }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBe(laura.id))
    expect(await screen.findByText('Now your pick')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBe(brian.id))
  })

  it('History: a watch with no pick offers "Add who picked", and Undo removes it again', async () => {
    seed([{ watchedAt: hoursAgo(50), movie: heat, discoveredVia: null }])
    window.location.hash = '#/history'
    setActiveProfileId(laura.id)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Menu for Heat' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add who picked' }))
    expect(screen.getByText('No pick was recorded for this night. Saves straight away.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: brian.name }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBe(brian.id))
    expect(await screen.findByText(`Now ${brian.name}’s pick`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBeUndefined())
  })
})

describe('App - whose turn', () => {
  const [laura, brian] = PROFILES
  const heat = { tmdbId: 949, title: 'Heat', year: 1995, posterPath: null, tomatometer: null, popcornmeter: null }
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
  const seed = (history: WatchEntry[]) => resetStoreForTests({ ...getStoreSnapshot(), history })

  it('shows nothing before the first pick', async () => {
    await renderApp(laura.id)
    await screen.findByRole('searchbox')
    expect(screen.queryByText(/turn to pick/)).not.toBeInTheDocument()
  })

  it('shows whose turn on Home, and ✓ gives the pick to them', async () => {
    seed([{ watchedAt: daysAgo(40), movie: heat, discoveredVia: null, pickedBy: laura.id, ratings: { [laura.id]: 'up', [brian.id]: 'up' } }])
    await renderApp(laura.id)
    expect(await screen.findByText(`${brian.name}’s turn to pick`)).toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox'), 'rushmore')
    await userEvent.click(await screen.findByRole('button', { name: /mark rushmore as watched/i }))
    await waitFor(() => expect(getHistory()[0].pickedBy).toBe(brian.id))
    expect(screen.getByRole('status')).toHaveTextContent(`Tonight’s feature: Rushmore · ${brian.name}’s pick`)
    expect(screen.getByText('Your turn to pick')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    const sheet = await screen.findByRole('dialog', { name: 'When did you watch it?' })
    expect(within(sheet).getByText(`It was ${brian.name}’s turn. Change it if you swapped — the next turn follows.`)).toBeInTheDocument()
  })
})

describe('App - pick for us', () => {
  const [laura, brian] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

  it('hides the button when the Watchlist is empty', async () => {
    await renderApp(laura.id)
    await screen.findByRole('searchbox')
    expect(screen.queryByRole('button', { name: /pick for us/i })).not.toBeInTheDocument()
  })

  it('picks from whoever’s turn it is and ✓ logs it as their pick', async () => {
    // Films 2 and 3 stream on Netflix; film 4 is buy-only, so it is never drawn.
    const server = vi.mocked(fetch).getMockImplementation()!
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const m = /\/movie\/(\d+)\/watch\/providers/.exec(String(url))
      if (m) return { ok: true, status: 200, json: async () => ({ results: { US: { flatrate: m[1] === '4' ? [] : [{ provider_id: 8 }] } } }) }
      return server(url, init)
    }))
    resetStoreForTests({
      ...getStoreSnapshot(),
      enabledServices: ['netflix'],
      history: [{ watchedAt: daysAgo(3), movie: film(1, 'Old'), discoveredVia: null, pickedBy: laura.id, ratings: { [laura.id]: 'up', [brian.id]: 'up' } }],
      watchlist: [
        { addedAt: daysAgo(3), profileId: brian.id, movie: film(4, 'Paper Tiger'), runtimeMin: 100 },
        { addedAt: daysAgo(2), profileId: brian.id, movie: film(2, 'Brian Film'), runtimeMin: 100 },
        { addedAt: daysAgo(1), profileId: laura.id, movie: film(3, 'Laura Film'), runtimeMin: 100 },
      ],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('button', { name: /pick for us/i }))
    const sheet = await screen.findByRole('dialog', { name: 'Pick for us' })
    expect(within(sheet).getByText(`From ${brian.name}’s Watchlist · 1 film`)).toBeInTheDocument()
    expect(within(sheet).getByRole('heading', { name: 'Brian Film' })).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: '✓ Watch tonight' }))
    await waitFor(() => expect(getHistory()[0].movie.tmdbId).toBe(2))
    expect(getHistory()[0].pickedBy).toBe(brian.id)
    expect(getStoreSnapshot().watchlist.map((e) => e.movie.tmdbId).sort()).toEqual([3, 4])
    expect(screen.queryByRole('dialog', { name: 'Pick for us' })).not.toBeInTheDocument()
  })
})

describe('App - pick for us remembers tonight’s length', () => {
  const [laura] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

  it('reopens on the chosen length chip until Any is chosen', async () => {
    const server = vi.mocked(fetch).getMockImplementation()!
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (/\/movie\/\d+\/watch\/providers/.test(String(url))) return { ok: true, status: 200, json: async () => ({ results: { US: { flatrate: [{ provider_id: 8 }] } } }) }
      return server(url, init)
    }))
    resetStoreForTests({
      ...getStoreSnapshot(),
      enabledServices: ['netflix'],
      watchlist: [
        { addedAt: daysAgo(2), profileId: laura.id, movie: film(2, 'Long One'), runtimeMin: 150 },
        { addedAt: daysAgo(1), profileId: laura.id, movie: film(3, 'Short One'), runtimeMin: 80 },
      ],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('button', { name: /pick for us/i }))
    let sheet = await screen.findByRole('dialog', { name: 'Pick for us' })
    await userEvent.click(await within(sheet).findByRole('button', { name: 'Under 90m' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: /pick for us/i }))
    sheet = await screen.findByRole('dialog', { name: 'Pick for us' })
    expect(await within(sheet).findByRole('button', { name: 'Under 90m' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(sheet).getByRole('heading', { name: 'Short One' })).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Any' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: /pick for us/i }))
    sheet = await screen.findByRole('dialog', { name: 'Pick for us' })
    expect(await within(sheet).findByRole('button', { name: 'Any' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('App - swipe together', () => {
  const [laura, brian] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
  const streamEverything = () => {
    const server = vi.mocked(fetch).getMockImplementation()!
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (/\/movie\/\d+\/watch\/providers/.test(String(url))) return { ok: true, status: 200, json: async () => ({ results: { US: { flatrate: [{ provider_id: 8 }] } } }) }
      return server(url, init)
    }))
  }

  it('hides the button with fewer than two films on the Watchlist', async () => {
    resetStoreForTests({ ...getStoreSnapshot(), watchlist: [{ addedAt: daysAgo(1), profileId: laura.id, movie: film(2, 'Only One'), runtimeMin: 100 }] })
    await renderApp(laura.id)
    await screen.findByRole('searchbox')
    expect(screen.getByRole('button', { name: /pick for us/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /swipe together/i })).not.toBeInTheDocument()
  })

  it('both swipe on one phone, passing it between them', async () => {
    streamEverything()
    resetStoreForTests({
      ...getStoreSnapshot(),
      enabledServices: ['netflix'],
      watchlist: [
        { addedAt: daysAgo(2), profileId: brian.id, movie: film(2, 'First Film'), runtimeMin: 100 },
        { addedAt: daysAgo(1), profileId: laura.id, movie: film(3, 'Second Film'), runtimeMin: 100 },
      ],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('button', { name: /swipe together/i }))
    const sheet = await screen.findByRole('dialog', { name: 'Swipe together' })
    const swipe = async (label: RegExp) => userEvent.click(await within(sheet).findByRole('button', { name: label }))
    await swipe(/watch it/i); await swipe(/not tonight/i) // Laura likes one film
    await userEvent.click(await within(sheet).findByRole('button', { name: `${brian.name}’s turn` }))
    await swipe(/not tonight/i); await swipe(/watch it/i) // Brian likes the other: no overlap
    expect(within(sheet).getByRole('heading', { name: 'No double feature tonight' })).toBeInTheDocument()
  })
})

describe('App - watch again', () => {
  const [laura, brian] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 1995, posterPath: null, tomatometer: null, popcornmeter: null })
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
  const loved = { [laura.id]: 'love' as const, [brian.id]: 'love' as const }
  const streamEverything = () => {
    const server = vi.mocked(fetch).getMockImplementation()!
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (/\/movie\/\d+\/watch\/providers/.test(String(url))) return { ok: true, status: 200, json: async () => ({ results: { US: { flatrate: [{ provider_id: 8 }] } } }) }
      return server(url, init)
    }))
  }

  it('hides the button until a film was loved a year or more ago', async () => {
    resetStoreForTests({ ...getStoreSnapshot(), history: [{ watchedAt: daysAgo(30), movie: film(1, 'Recent Love'), discoveredVia: null, ratings: loved }] })
    await renderApp(laura.id)
    await screen.findByRole('searchbox')
    expect(screen.queryByRole('button', { name: /watch again/i })).not.toBeInTheDocument()
  })

  it('lists streamable loved films and opens one', async () => {
    streamEverything()
    resetStoreForTests({
      ...getStoreSnapshot(), enabledServices: ['netflix'],
      history: [{ watchedAt: daysAgo(500), movie: film(1, 'Old Love'), discoveredVia: null, ratings: loved }],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('button', { name: /watch again/i }))
    const sheet = await screen.findByRole('dialog', { name: 'Watch again' })
    await userEvent.click(await within(sheet).findByRole('button', { name: /Old Love/ }))
    expect(screen.queryByRole('dialog', { name: 'Watch again' })).not.toBeInTheDocument()
  })

  it('says so when no loved film is on the household’s services', async () => {
    resetStoreForTests({
      ...getStoreSnapshot(), enabledServices: ['netflix'],
      history: [{ watchedAt: daysAgo(500), movie: film(1, 'Old Love'), discoveredVia: null, ratings: loved }],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('button', { name: /watch again/i }))
    const sheet = await screen.findByRole('dialog', { name: 'Watch again' })
    expect(await within(sheet).findByText('No encore tonight')).toBeInTheDocument()
  })
})

describe('App - Watchlist prune', () => {
  const [laura] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

  it('removes watched films in one go, Undo puts them back; Keep restarts an old film', async () => {
    resetStoreForTests({
      ...getStoreSnapshot(),
      history: [
        { watchedAt: daysAgo(3), movie: film(1, 'Seen A'), discoveredVia: null },
        { watchedAt: null, movie: film(2, 'Seen B'), discoveredVia: null },
      ],
      watchlist: [
        { addedAt: daysAgo(10), profileId: laura.id, movie: film(1, 'Seen A') },
        { addedAt: daysAgo(10), profileId: laura.id, movie: film(2, 'Seen B') },
        { addedAt: daysAgo(300), profileId: laura.id, movie: film(3, 'Old One') },
        { addedAt: daysAgo(1), profileId: laura.id, movie: film(4, 'New One') },
      ],
    })
    await renderApp(laura.id)
    await userEvent.click(await screen.findByRole('link', { name: /watchlist/i }).catch(() => screen.findByRole('button', { name: /^watchlist$/i })))
    const card = await screen.findByRole('region', { name: 'Tidy the Watchlist' })
    expect(within(card).getByText('2 films you’ve watched')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(getStoreSnapshot().watchlist.map((e) => e.movie.tmdbId).sort()).toEqual([3, 4]))
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(getStoreSnapshot().watchlist).toHaveLength(4))

    await userEvent.click(within(screen.getByRole('region', { name: 'Tidy the Watchlist' })).getByRole('button', { name: 'Review' }))
    const sheet = await screen.findByRole('dialog', { name: 'Saved over 6 months ago' })
    expect(within(sheet).getByText('Old One')).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Saved over 6 months ago' })).not.toBeInTheDocument())
    const kept = getStoreSnapshot().watchlist.find((e) => e.movie.tmdbId === 3)!
    expect(Date.now() - Date.parse(kept.addedAt)).toBeLessThan(60_000)
  })
})

describe('App - Your year', () => {
  const [laura] = PROFILES
  const film = (tmdbId: number, title: string) => ({ tmdbId, title, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null })

  it('Rewind shows the latest year with nights; the card opens the recap and ‹ steps back a year', async () => {
    resetStoreForTests({
      ...getStoreSnapshot(),
      history: [
        { watchedAt: '2026-03-02T20:00:00', movie: film(1, 'One'), discoveredVia: null, runtimeMin: 120 },
        { watchedAt: '2026-03-09T20:00:00', movie: film(2, 'Two'), discoveredVia: null, runtimeMin: 60 },
        { watchedAt: '2025-06-01T20:00:00', movie: film(3, 'Three'), discoveredVia: null },
      ],
    })
    await renderApp(laura.id)
    await userEvent.click(within(screen.getByRole('navigation', { name: /tabs|main/i })).getByRole('button', { name: 'Rewind' }))
    await userEvent.click(await screen.findByRole('button', { name: /Your 2026.*2 films · 3 hours/ }))
    expect(await screen.findByRole('heading', { name: 'Your 2026' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/rewind/you/2026')
    await userEvent.click(screen.getByRole('button', { name: 'Previous year, 2025' }))
    expect(await screen.findByRole('heading', { name: 'Your 2025' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/rewind/you/2025')
  })
})

describe('App - rate past films', () => {
  const [laura] = PROFILES
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
  const old = (n: number): WatchEntry[] => Array.from({ length: n }, (_, i) => ({
    watchedAt: daysAgo(60 + i), discoveredVia: null,
    movie: { tmdbId: 5000 + i, title: `Old ${i}`, year: 2000, posterPath: null, tomatometer: null, popcornmeter: null },
  }))
  const seed = (history: WatchEntry[]) => resetStoreForTests({ ...getStoreSnapshot(), history })

  it('offers the sweep once on Home when 5+ films are unrated; Start opens it', async () => {
    seed(old(5))
    await renderApp(laura.id)
    const sheet = await screen.findByRole('dialog', { name: 'Rate past films' })
    expect(within(sheet).getByText('Rate 5 films you’ve seen?')).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Start' }))
    expect(await screen.findByText('1 of 5')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/history/rate')
    await userEvent.click(screen.getByRole('radio', { name: 'Loved it' }))
    await waitFor(() => expect(getHistory().find((e) => e.movie.tmdbId === 5000)?.ratings).toEqual({ [laura.id]: 'love' }))
    expect(screen.getByText('2 of 5')).toBeInTheDocument()
  })

  it('Not now is final for that profile', async () => {
    seed(old(5))
    await renderApp(laura.id)
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Rate past films' })).getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(ratePastPrompted(laura.id)).toBe(true)
  })

  it('does not offer it under 5 films', async () => {
    seed(old(4))
    await renderApp(laura.id)
    await screen.findByRole('searchbox')
    expect(screen.queryByRole('dialog', { name: 'Rate past films' })).not.toBeInTheDocument()
  })

  it('a cold load of the sweep keeps its list as you rate (no film skipped)', async () => {
    seed(old(3))
    window.location.hash = '#/history/rate'
    setActiveProfileId(laura.id)
    render(<App />)
    expect(await screen.findByText('1 of 3')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'Liked it' }))
    expect(await screen.findByText('2 of 3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Old 1' })).toBeInTheDocument()
  })

  it('History links to the sweep while any film is unrated', async () => {
    seed(old(2))
    window.location.hash = '#/history'
    setActiveProfileId(laura.id)
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: /Rate past films/ }))
    expect(await screen.findByText('1 of 2')).toBeInTheDocument()
  })
})



describe('App - offline', () => {
  const heat: WatchEntry = {
    watchedAt: '2026-08-08T20:00:00.000Z',
    movie: { tmdbId: 949, title: 'Heat', year: 1995, posterPath: null, tomatometer: 83, popcornmeter: null },
    discoveredVia: null,
  }

  /** Our API unreachable, TMDB search still answering, so a save is the only thing that fails. */
  function goOffline() {
    const base = (globalThis.fetch as unknown) as (url: string, init?: RequestInit) => Promise<Response>
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string, init?: RequestInit) =>
      /^\/api\/(store|scores|session)/.test(String(url)) ? Promise.reject(new TypeError('Failed to fetch')) : base(url, init)))
    return base
  }

  afterEach(() => { setSnapshotBackendForTests(null); setOffline(false) })

  it('opens on the saved copy with a banner, and words a failed save as offline', async () => {
    let held: SavedHousehold | null = {
      store: { ...emptyStore(), history: [heat] }, scores: {}, savedAt: '2026-12-20T20:00:00.000Z',
    }
    setSnapshotBackendForTests({ get: async () => held, put: async (v) => { held = v }, remove: async () => { held = null } })
    goOffline()

    await renderApp()

    expect(screen.getByRole('status')).toHaveTextContent('Offline, showing saved data')
    await tapWatchButton()
    expect(await screen.findByRole('alert')).toHaveTextContent("You're offline, that wasn't saved.")
  })

  it('drops the banner and refreshes when the connection comes back', async () => {
    setSnapshotBackendForTests({
      get: async () => ({ store: { ...emptyStore(), history: [heat] }, scores: {}, savedAt: 'x' }),
      put: async () => {}, remove: async () => {},
    })
    const base = goOffline()
    await renderApp()
    expect(screen.getByRole('status')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn().mockImplementation(base))
    window.dispatchEvent(new Event('online'))

    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  })

  it('shows no banner while online', async () => {
    await renderApp()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})


describe('App - recommendations prefetch', () => {
  const heat: WatchEntry = {
    watchedAt: '2026-08-08T20:00:00.000Z',
    movie: { tmdbId: 949, title: 'Heat', year: 1995, posterPath: null, tomatometer: 83, popcornmeter: null },
    discoveredVia: null,
  }

  /** Adds an empty recommendations answer to the fake server; returns the source ids asked for so far. */
  function trackSources() {
    const base = (globalThis.fetch as unknown) as (url: string, init?: RequestInit) => Promise<Response>
    const f = vi.fn().mockImplementation((url: string, init?: RequestInit) =>
      String(url).startsWith('/api/recommendations')
        ? Promise.resolve({ ok: true, status: 200, json: async () => ({ items: [] }) })
        : base(url, init))
    vi.stubGlobal('fetch', f)
    return () => f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/recommendations'))
      .map((url) => Number(new URL(url, 'http://app').searchParams.get('source')))
  }

  it('asks for the home recommendations once: the early request and the screen share it', async () => {
    resetStoreForTests({ ...emptyStore(), history: [heat] })
    const sources = trackSources()

    await renderApp()

    expect(sources()).toEqual([949])
  })

  it('asks for the new list as soon as a film is logged, and reuses the old one after an undo', async () => {
    resetStoreForTests({ ...emptyStore(), history: [heat] })
    const sources = trackSources()
    await renderApp()

    await tapWatchButton()
    await waitFor(() => expect(sources()).toEqual([949, 1585]))

    await userEvent.click(await screen.findByRole('button', { name: /undo watched for rushmore/i }))
    await waitFor(() => expect(getHistory()).toHaveLength(1))
    expect(sources()).toEqual([949, 1585])
  })

  it.each([
    { rating: 'Didn’t like it', asked: [949, 1585], why: 'moves the row to a film this profile loved' },
    { rating: 'Liked it', asked: [949], why: 'leaves the row where it is' },
  ])('rating the last film "$rating" $why', async ({ rating, asked }) => {
    const me = PROFILES[0].id
    const loved: WatchEntry = {
      ...heat, watchedAt: '2026-08-01T20:00:00.000Z', ratings: { [me]: 'love' },
      movie: { ...heat.movie, tmdbId: 1585, title: 'Rushmore' },
    }
    resetStoreForTests({ ...emptyStore(), history: [{ ...heat, ratingPromptDone: [me], pickedBy: me }, loved] })
    const sources = trackSources()
    window.location.hash = '#/history'
    setActiveProfileId(me)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /^Rate it →\s*Heat$/ }))
    await userEvent.click(screen.getByRole('radio', { name: rating }))

    await waitFor(() => expect(getHistory()[0].ratings?.[me]).toBeDefined())
    await waitFor(() => expect(screen.queryByRole('radio', { name: rating })).not.toBeInTheDocument())
    await waitFor(() => expect(sources()).toEqual(asked))
  })

  it('draws the remembered row at launch with no signal, and locking wipes it', async () => {
    const item = { ...heat.movie, tmdbId: 1, title: 'Ronin', popularity: 1, popcornmeter: 80, availability: { streaming: [], rent: [] }, overview: null, viaActors: [] }
    const key = `949:${LIST_RULE}`
    const device = { held: { [PROFILES[0].id]: { key, list: { items: [item], actorFilms: {} }, savedAt: Date.now() } } as Record<string, RememberedList> | null }
    resetRememberedListsForTests({
      get: async () => device.held, put: async (v) => { device.held = v }, remove: async () => { device.held = null },
    })
    resetStoreForTests({ ...emptyStore(), history: [heat] })
    const base = (globalThis.fetch as unknown) as (url: string, init?: RequestInit) => Promise<Response>
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) =>
      String(url).startsWith('/api/recommendations') ? Promise.reject(new TypeError('offline')) : base(url, init)))

    await renderApp()
    expect(screen.getByText('Because you watched Heat')).toBeInTheDocument()
    expect(screen.getByText('Ronin')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })))
    await act(async () => { await apiFetch('/api/store') })
    expect(device.held).toBeNull()
  })
})

describe('App - Rewind toasts', () => {
  it('says a film is on the watchlist, then that it is in the books', async () => {
    const appServer = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => String(url).startsWith('/api/rewind')
      ? { ok: true, status: 200, json: async () => ({ films: [{ tmdbId: 1, title: 'Film 1', posterPath: null, releaseDate: '2019-05-01', voteAverage: 8, voteCount: 900, popularity: 1 }], formerIds: [] }) }
      : appServer(url, init)))
    window.location.hash = '#/rewind/2019'
    setActiveProfileId(PROFILES[0].id)
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: /add film 1 to watchlist/i }))
    expect(await screen.findByText('Coming soon: Film 1 is on the watchlist')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Mark Film 1 as watched' }))
    expect(await screen.findByText('Film 1 is in the books')).toBeInTheDocument()
  })
})
