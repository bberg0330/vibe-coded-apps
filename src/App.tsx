import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { lastNavigation, setNavigation } from './hooks/useScrollRestoration'
import { usePendingSet } from './hooks/usePendingSet'
import { useUndoToast } from './hooks/useUndoToast'
import { flushSync } from 'react-dom'
import { Analytics } from '@vercel/analytics/react'
import { SearchScreen } from './screens/SearchScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { WatchlistScreen } from './screens/WatchlistScreen'
import { ProfileGate } from './components/ProfileGate'
import { PasscodeGate } from './components/PasscodeGate'
import { TopBar } from './components/TopBar'
import { isBareHash, rememberedTab, rememberTab } from './data/lastTab'
import { TabBar, type Tab } from './components/TabBar'
import { OptionSheet } from './components/OptionSheet'
import { MarkWatchedSheet } from './components/MarkWatchedSheet'
import { WhatsNewSheet, type WhatsNewKind } from './components/WhatsNewSheet'
import { RatePastPrompt } from './components/RatePastPrompt'
import { RatingSheet } from './components/RatingSheet'
import { pendingRatings, latestWatch, ratingOf, pastToRate, ratePastPrompted, markRatePastPrompted, RATE_PAST_PROMPT_MIN } from './data/ratings'
import { whoseTurn, turnLine, possessive, pickHint } from './data/turns'
import { pickPool, streamableOnly } from './data/pickForUs'
import { MIN_DECK, buildDeck } from './data/swipeTogether'
import { entryBlend } from './data/watchlistView'
import { useStreamingLookup } from './hooks/useStreamingLookup'
import { usePlexFilms } from './hooks/usePlexFilms'
import { getEnabledServices } from './data/providers'
import { PickSheet } from './components/PickSheet'
import { SwipeSheet } from './components/SwipeSheet'
import { WatchAgainSheet } from './components/WatchAgainSheet'
import { MAX_FILMS as WATCH_AGAIN_MAX, asLookupEntries, watchAgainFilms } from './data/watchAgain'
import { getMovieRuntime } from './api/tmdb'
import { latestRelease, getSeenRelease, markReleaseSeen, unseenReleases, RELEASE_NOTES, type ReleaseNote } from './data/releaseNotes'
import { AlertsPanel } from './components/AlertsPanel'
import type { Alert } from './api/alerts'
import { useAlerts } from './hooks/useAlerts'
import { Button } from './components/Button'
import { Toast } from './components/Toast'
import { freshWatch, logWatch, undoLastWatch, getHistory, watchCount, deleteWatch, markSeenBefore, unmarkSeenBefore, getSeenBefore, restoreWatch, setSeenBeforeDate, moveToSeenBefore, rateWatch, setPickedBy, setRuntime, dismissRatingPrompt, type DatedWatch } from './data/history'
import { SeenBeforeScreen } from './screens/SeenBeforeScreen'
import { getCachedScores, getRtScores } from './data/scores'
import { cachedGenres, rememberGenres } from './data/genreCache'
import { prefetchWatchlistFacts } from './data/prefetchFacts'
import { tasteWeightOf } from './data/tasteWeights'
import { rememberLength, rememberedLength } from './data/pickMood'
import { pickSourceMovie, prefetchRecommendations } from './data/recommendations'
import { loadRememberedLists } from './data/rememberedLists'
import type { RewindFilm } from './api/rewind'
import { getNowWatching, cancelWatching } from './data/watching'
import {
  getWatchlist, getWatchlistEntry, isOnWatchlist, addToWatchlist, removeFromWatchlist, restoreToWatchlist, setWatchlistRuntime, keepOnWatchlist,
} from './data/watchlist'
import { loadStore, getStoreSnapshot } from './data/store'
import { loadScores } from './data/scores'
import { writeError } from './data/connection'
import { useOffline } from './hooks/useOffline'
import { OfflineBanner } from './components/OfflineBanner'
import { checkSession, onLocked, type SessionState } from './data/session'
import { migrateFromLocalStorage } from './data/migrate'
import { PROFILES, type ProfileId } from './data/profiles'
import { getActiveProfileId, setActiveProfileId } from './data/activeProfile'
import { hashFor, parseHash, rehydrate, RehydrationError } from './router'
import { Lazy, CastScreen, FilmographyScreen, YourYearScreen, SettingsSheet, RatePastScreen, RewindScreen, RewindYearScreen, preloadScreensWhenIdle } from './lazyScreens'
import { ScoresSheetHost } from './components/ScoresSheet'
import type { Movie, Rating, WatchEntry, WatchingEntry, WatchlistEntry, Screen } from './types'

/** The tab a screen belongs to. Cast and Filmography are drill-downs reached from any tab, so none is highlighted. */
function tabFor(screen: Screen): Tab | null {
  if (screen.kind === 'cast' || screen.kind === 'filmography') return null
  if (screen.kind === 'rewind' || screen.kind === 'rewindYear' || screen.kind === 'yourYear') return 'rewind'
  if (screen.kind === 'seenBefore' || screen.kind === 'logFilm' || screen.kind === 'ratePast') return 'history'
  return screen.kind === 'history' || screen.kind === 'watchlist' ? screen.kind : 'search'
}

/** How long a tab tap waits for the browser's history.go to land before resetting the stack itself. */
const TAB_RESET_FALLBACK_MS = 300

/** What the Back button calls the screen it returns to. */
function backLabelFor(screen: Screen): string {
  switch (screen.kind) {
    case 'search': return 'Search'
    case 'watchlist': return 'Watchlist'
    case 'history': return 'History'
    case 'rewind': return 'Rewind'
    case 'rewindYear': return String(screen.year)
    case 'yourYear': return `Your ${screen.year}`
    case 'seenBefore': return 'Seen before'
    case 'logFilm': return 'Log a film'
    case 'ratePast': return 'Rate past films'
    case 'cast': return screen.movie.title
    case 'filmography': return screen.actor.name
  }
}

/** A Rewind film as the Movie the rest of the app stores (watchlist, history, Cast screen). */
function rewindMovie(film: RewindFilm, availability: Movie['availability'] = { streaming: [], rent: [] }): Movie {
  const scores = getCachedScores(film.tmdbId)
  return {
    tmdbId: film.tmdbId, title: film.title, posterPath: film.posterPath, popularity: film.popularity,
    year: film.releaseDate ? Number(film.releaseDate.slice(0, 4)) : null,
    tomatometer: scores?.critic ?? null, popcornmeter: scores?.audience ?? null,
    availability, overview: null,
  }
}

/** An alert's film as a Movie, for the Cast screen and logging a watch. */
function alertMovie(a: Alert): Movie {
  const scores = getCachedScores(a.tmdbId)
  return {
    tmdbId: a.tmdbId, title: a.title, posterPath: a.posterPath, year: null, popularity: 0,
    tomatometer: scores?.critic ?? null, popcornmeter: scores?.audience ?? null,
    availability: { streaming: [], rent: [] }, overview: null,
  }
}

/** A stored film snapshot as the full `Movie` the screens and cards take. */
function asMovie(movie: WatchEntry['movie']): Movie {
  return { ...movie, popularity: 0, availability: { streaming: [], rent: [] }, overview: null }
}

function profileName(id: string): string {
  return PROFILES.find((p) => p.id === id)?.name ?? id
}

export default function App() {
  const [entries, setEntries] = useState<Screen[]>([{ kind: 'search' }])
  const [pointer, setPointer] = useState(0)
  const current = entries[pointer]

  const [locationError, setLocationError] = useState<string | null>(null)

  // Who's using this device — local, no store/network involved. Drives
  // whose recent watches seed the recommendations.
  const [activeProfileId, setActiveProfileIdState] = useState<ProfileId | null>(
    () => getActiveProfileId(),
  )

  const selectProfile = (id: ProfileId) => {
    setActiveProfileIdState(id)
    setActiveProfileId(id)
    // A leftover cancel error belongs to the previous profile's session.
    setWatchingError(null)
  }

  const navigate = (screen: Screen) => {
    setNavigation('forward')
    const nextEntries = [...entries.slice(0, pointer + 1), screen]
    const nextPointer = nextEntries.length - 1
    setEntries(nextEntries)
    setPointer(nextPointer)
    setLocationError(null)
    history.pushState({ pointer: nextPointer }, '', hashFor(screen))
  }

  /** Swaps the current screen in place (e.g. Your year's ‹ › switcher), so Back still leaves it in one step. */
  const replace = (screen: Screen) => {
    setNavigation('forward') // the new year opens at the top
    setEntries((prev) => prev.map((s, i) => (i === pointer ? screen : s)))
    history.replaceState({ pointer }, '', hashFor(screen))
  }

  const goBack = () => history.back()

  // Screens without their own scroll restoration would otherwise open wherever
  // the previous screen was scrolled.
  useLayoutEffect(() => {
    if (lastNavigation() === 'forward') window.scrollTo(0, 0)
  }, [pointer, entries])

  // A tab tap resets the stack to [Search, that tab] so Back never replays
  // earlier tabs and home is always one Back away. The browser can't drop
  // entries, so from deeper than the first screen we step back to entry 0
  // (`pendingTab` is picked up by the popstate that lands there) and push the
  // tab on top of it, which also discards the entries ahead.
  const pendingTab = useRef<Tab | null>(null)
  const goToTabRoot = (tab: Tab) => {
    setNavigation('forward') // a tab tap opens its screen at the top, whichever path got here
    const stack: Screen[] = tab === 'search' ? [{ kind: 'search' }] : [{ kind: 'search' }, { kind: tab }]
    setEntries(stack)
    setPointer(stack.length - 1)
    setLocationError(null)
    history.replaceState({ pointer: 0 }, '', hashFor(stack[0]))
    if (stack.length > 1) history.pushState({ pointer: 1 }, '', hashFor(stack[1]))
  }
  const selectTab = (tab: Tab) => {
    if (modalOpen) return // a modal is over the tab bar; its own Back handling owns history
    setAlertsOpen(false)
    if (entries[pointer].kind === tab) return // already on that tab's first screen
    if (pointer === 0) goToTabRoot(tab)
    else {
      pendingTab.current = tab
      history.go(-pointer)
      // If the browser can't step back that far there is no popstate to wait
      // for, and a stale pendingTab would hijack the next unrelated Back.
      window.setTimeout(() => {
        if (pendingTab.current !== tab) return
        pendingTab.current = null
        goToTabRoot(tab)
      }, TAB_RESET_FALLBACK_MS)
    }
  }

  // A counter forces re-render after a history write, since history lives outside React state.
  const [historyVersion, setHistoryVersion] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  const release = latestRelease()
  // What the sheet lists: the latest release, the unseen ones after time away, or all of them from Settings.
  const [whatsNewKind, setWhatsNewKind] = useState<WhatsNewKind>('latest')
  const [catchUp, setCatchUp] = useState<{ releases: ReleaseNote[]; since: string | undefined }>({ releases: [], since: undefined })
  // Opened from Settings, which unmounts, so its opener is gone: focus goes back to the Settings button on close.
  const whatsNewFromSettings = useRef(false)
  const closeWhatsNew = () => {
    setWhatsNewOpen(false)
    if (!whatsNewFromSettings.current) return
    whatsNewFromSettings.current = false
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.topbar button[aria-label="Settings"]')?.focus())
  }
  const [profileSheetOpen, setProfileSheetOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  // The film a ✓ is asking "when?" about (the Mark as watched sheet), if any. `moveFrom` is
  // set when it was opened by "Not tonight?": the tonight watch (its date) that Some time ago moves.
  const [markSheet, setMarkSheet] = useState<
    { movie: Movie; via: WatchEntry['discoveredVia']; forceLog: boolean; moveFrom?: string; pickOnly?: boolean } | null
  >(null)
  // Log a film: the optional rating chosen in the sheet before Tonight / Some time ago.
  const [logRating, setLogRating] = useState<Rating | undefined>(undefined)
  // The "How was movie night?" prompt: the watches it asks about, frozen at open. Asked at most once per app load.
  const [ratingPrompt, setRatingPrompt] = useState<DatedWatch[] | null>(null)
  const ratingPromptAsked = useRef(false)
  // The open prompt, for closers that run outside a render (the Back gesture's flushSync).
  const ratingPromptRef = useRef<DatedWatch[] | null>(null)
  ratingPromptRef.current = ratingPrompt
  // The one-time "Rate past films" Home prompt: how many films it offers, while open.
  const [ratePastPrompt, setRatePastPrompt] = useState<number | null>(null)
  const [pickOpen, setPickOpen] = useState(false)
  const [swipeOpen, setSwipeOpen] = useState(false)
  const [againOpen, setAgainOpen] = useState(false)
  // Pick for us and Swipe together draw only from films on the household's services.
  const pickStreaming = useStreamingLookup(getWatchlist(), pickOpen || swipeOpen)
  const pickPlex = usePlexFilms(getWatchlist(), pickOpen || swipeOpen)
  // Watch again: films loved a year or more ago, limited to what streams on the household's services once the sheet opens.
  const againCandidates = watchAgainFilms(getStoreSnapshot().history)
  const againEntries = asLookupEntries(againCandidates)
  const againStreaming = useStreamingLookup(againEntries, againOpen)
  const againPlex = usePlexFilms(againEntries, againOpen)
  const againFilms = againStreaming && (() => {
    const ok = new Set(streamableOnly(againEntries, againStreaming, getEnabledServices(), new Set([...againPlex].filter(([, f]) => !f.stale).map(([id]) => id))).map((e) => e.movie.tmdbId))
    return againCandidates.filter((f) => ok.has(f.movie.tmdbId)).slice(0, WATCH_AGAIN_MAX)
  })()
  const runtimeLookups = useRef(new Set<number>())
  // True once What's new or the rating prompt opened this load: the sweep prompt never shares an open with them.
  const otherPromptShown = useRef(false)
  // The sweep's films, frozen when it opens so answers don't reshuffle it.
  const [ratePastFilms, setRatePastFilms] = useState<WatchEntry[] | null>(null)
  // Rating / pick writes in flight, by `${tmdbId}:${watchedAt}`.
  const { pending: pendingRate, start: startRate, finish: finishRate } = usePendingSet<string>()
  // Settings, the Mark as watched sheet, What's new and the rating prompt are modals, not routes: Back closes them without moving through history.
  const modalOpen = settingsOpen || markSheet !== null || whatsNewOpen || ratingPrompt !== null || ratePastPrompt !== null
  const { alerts, dropAlerts } = useAlerts(activeProfileId, () => setSaveError(writeError("Couldn't clear that alert — is the Movie Night server still running?")))

  // Films logged during THIS session. Undo is scoped to a misfired tap in
  // the current session, not to lifetime history: a film watched in a
  // previous session must append a new entry on tap, never delete an old
  // one. See the spec's "Logging trigger" and "Rewatches" sections.
  const [loggedThisSession, setLoggedThisSession] = useState<Set<number>>(new Set())
  const setLogged = (tmdbId: number, logged: boolean) => setLoggedThisSession((prev) => {
    const next = new Set(prev)
    if (logged) next.add(tmdbId)
    else next.delete(tmdbId)
    return next
  })

  // Guard against a second ✓ tap (or Rewind's Mark as watched) landing while a
  // save for the same film is in flight; see usePendingSet for why it's a ref.
  // `pendingWatch` is only for disabling buttons.
  const { pending: pendingWatch, start: startWatchSave, finish: finishWatchSave } = usePendingSet<number>()

  const [watchingError, setWatchingError] = useState<string | null>(null)

  // Watchlist saves: same in-flight guard (ref is the truth, state mirrors it
  // for the UI) as toggleWatched. `watchlistOverride` is the optimistic
  // overlay — the bookmark flips the instant it's tapped, then the store's
  // answer takes over once the save lands.
  const { pending: pendingWatchlist, start: startWatchlistSave, finish: finishWatchlistSave } = usePendingSet<number>()
  const [watchlistOverride, setWatchlistOverride] = useState<Map<number, boolean>>(new Map())

  // Watchlist entries that a ✓ in this session took off the list (logWatch
  // removes them server-side). Undoing that ✓ puts the entry back exactly as
  // it was — same "added by", same date. A ref: only read inside handlers.
  const removedOnWatchRef = useRef<Map<number, WatchlistEntry>>(new Map())

  // Same in-flight-guard + optimistic-update + revert-on-error pattern as
  // toggleWatched, for cancelling a misfired "watching
  // tonight" tap from HistoryScreen's Tonight rows. Keyed by
  // `${profileId}:${tmdbId}` since, unlike a single tmdbId, more than one
  // profile can be watching the same film at once.
  const { pending: pendingCancel, start: startCancel, finish: finishCancel } = usePendingSet<string>()
  const [optimisticallyCancelled, setOptimisticallyCancelled] = useState<Set<string>>(new Set())

  // Household passcode: nothing loads until this device is unlocked. Any
  // 401 from the API later (token expired or revoked) drops back to locked.
  const [session, setSession] = useState<SessionState | 'checking'>('checking')
  useEffect(() => {
    let cancelled = false
    checkSession().then((state) => { if (!cancelled) setSession(state) })
    const unsubscribe = onLocked(() => setSession('locked'))
    return () => { cancelled = true; unsubscribe() }
  }, [])

  const [booting, setBooting] = useState(true)
  // Bumped when the score cache lands after the home screen is up, so what reads it at render time redraws.
  const [, setScoresLanded] = useState(0)
  const [bootError, setBootError] = useState<string | null>(null)
  const [bootAttempt, setBootAttempt] = useState(0)
  const [saveError, setSaveError] = useState<string | null>(null)
  const offline = useOffline()

  const { toast, showUndo, settleToast, holdToast } = useUndoToast()

  /* History deletes wait for the toast; until then the entry is only hidden. */
  const [hiddenWatches, setHiddenWatches] = useState<Set<string>>(new Set())
  const setWatchHidden = (key: string, hidden: boolean) =>
    setHiddenWatches((prev) => {
      const next = new Set(prev)
      if (hidden) next.add(key)
      else next.delete(key)
      return next
    })
  const deleteWatchWithUndo = (entry: DatedWatch) => {
    const key = `${entry.movie.tmdbId}:${entry.watchedAt}`
    setWatchHidden(key, true)
    showUndo({
      message: `Deleted your ${entry.movie.title} watch`,
      action: () => setWatchHidden(key, false),
      commit: async () => {
        try {
          // keepalive: this commit may be running because the page is closing.
          await deleteWatch(entry.movie.tmdbId, entry.watchedAt, { keepalive: true })
        } catch {
          setSaveError(writeError("Couldn't delete that watch — is the Movie Night server still running?"))
        } finally {
          setWatchHidden(key, false)
          setHistoryVersion((v) => v + 1)
        }
      },
    })
  }

  useEffect(() => {
    if (session !== 'unlocked') return
    let cancelled = false
    setBooting(true)
    setBootError(null)

    // The score cache loads behind the home screen, not in front of it: it is
    // the slow half of boot (a paged read of every film's scores), and nothing
    // needs it to draw. Scores pop in when it lands. Its failure is swallowed
    // inside loadScores() itself rather than surfaced here.
    const storeBoot = loadStore().then(() => migrateFromLocalStorage())
    const remembered = loadRememberedLists()
    void loadScores().then(() => { if (!cancelled) setScoresLanded((n) => n + 1) })
    storeBoot
      .then(async () => {
        if (cancelled) return
        // Home's recommendations start loading now, while the screen is still being set up.
        const profileId = getActiveProfileId()
        if (profileId) prefetchRecommendations(profileId)
        // Search draws the remembered row on its first render, so the read (a few ms, begun above) has to be done.
        await remembered
        if (cancelled) return
        // A launch with no link opens the tab last used here; any real link wins.
        const route = isBareHash(window.location.hash)
          ? { kind: rememberedTab() }
          : parseHash(window.location.hash) ?? { kind: 'search' as const }
        try {
          const stack = await rehydrate(route)
          if (cancelled) return
          setEntries(stack)
          setPointer(stack.length - 1)
          history.replaceState({ pointer: 0 }, '', hashFor(stack[0]))
          for (let i = 1; i < stack.length; i++) {
            history.pushState({ pointer: i }, '', hashFor(stack[i]))
          }
        } catch (err) {
          if (cancelled) return
          setEntries([{ kind: 'search' }])
          setPointer(0)
          history.replaceState({ pointer: 0 }, '', '#/')
          setLocationError(err instanceof RehydrationError ? err.message
            : "Couldn't open that link — showing search instead.")
        }
        setBooting(false)
      })
      .catch((err) => {
        if (cancelled) return
        setBootError(err instanceof Error ? err.message : "Can't reach the Movie Night server")
        setBooting(false)
      })

    return () => { cancelled = true }
  }, [bootAttempt, session])

  // Remember the tab in use. Cast and Filmography belong to no tab, so they keep the last one.
  useEffect(() => {
    if (booting) return
    const tab = tabFor(current)
    if (tab) rememberTab(tab)
  }, [booting, current])

  // Once the app is up and idle, fetch the screens that load on demand so they open instantly and work offline.
  useEffect(() => (booting ? undefined : preloadScreensWhenIdle()), [booting])
  // Pick for us leans toward genres this household rates well: learn the genres of rated films in the background.
  useEffect(() => {
    if (booting || !activeProfileId) return undefined
    const timer = setTimeout(() => {
      void rememberGenres(getStoreSnapshot().history.filter((w) => w.ratings).map((w) => w.movie.tmdbId))
    }, 3000)
    return () => clearTimeout(timer)
  }, [booting, activeProfileId])

  // The film the home recommendations are based on moves with what's logged, undone and rated, and
  // with the profile. Ask for its list as soon as it changes, so the row is ready (or on its way) by the time Search is opened.
  const recommendationSourceId = useMemo(
    () => (booting || !activeProfileId ? null : pickSourceMovie(activeProfileId)?.tmdbId ?? null),
    [booting, activeProfileId, historyVersion],
  )
  useEffect(() => {
    if (activeProfileId && recommendationSourceId !== null) prefetchRecommendations(activeProfileId)
  }, [activeProfileId, recommendationSourceId])

  // Once per launch, when idle: warm the where-to-watch and genre lookups the Watchlist, Pick for us and Swipe together use.
  useEffect(() => (booting ? undefined : prefetchWatchlistFacts(getWatchlist())), [booting])

  // Back on the network while showing saved data: fetch the real store and scores, then redraw.
  useEffect(() => {
    if (!offline) return
    const refresh = () => {
      loadStore().then(() => setHistoryVersion((v) => v + 1)).catch(() => { /* still offline: the banner stays */ })
      void loadScores().then(() => setScoresLanded((n) => n + 1))
    }
    window.addEventListener('online', refresh)
    return () => window.removeEventListener('online', refresh)
  }, [offline])

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (modalOpen) {
        // flushSync: a real back-swipe's popstate must be answered by a
        // synchronous re-push, or the browser briefly shows the screen
        // underneath before React's next paint reverts it — a visible flash
        // on exactly the gesture this is meant to make seamless.
        pendingTab.current = null
        whatsNewFromSettings.current = false
        flushSync(() => { setSettingsOpen(false); setMarkSheet(null); setWhatsNewOpen(false); closeRatingPrompt(); setRatePastPrompt(null) })
        // Settings and the Mark as watched sheet are modals, not routes:
        // closing one must not actually move through history, so re-assert
        // the current entry to cancel the browser's own back navigation.
        history.pushState({ pointer }, '', hashFor(entries[pointer]))
        return
      }

      if (pendingTab.current) {
        const tab = pendingTab.current
        pendingTab.current = null
        goToTabRoot(tab)
        return
      }

      const state = event.state as { pointer?: number } | null
      if (state && typeof state.pointer === 'number' && state.pointer >= 0
        && state.pointer < entries.length) {
        setNavigation('back')
        setPointer(state.pointer)
        return
      }

      // Somewhere with no matching in-memory entry — a direct URL edit, or
      // history from before this page load. Treat it exactly like a cold
      // load: parse and rehydrate.
      setNavigation('back')
      const route = parseHash(window.location.hash)
      if (!route) {
        setEntries([{ kind: 'search' }])
        setPointer(0)
        history.replaceState({ pointer: 0 }, '', '#/')
        setLocationError("Couldn't open that link — showing search instead.")
        return
      }
      rehydrate(route)
        .then((stack) => {
          setEntries(stack)
          setPointer(stack.length - 1)
          history.replaceState({ pointer: 0 }, '', hashFor(stack[0]))
          for (let i = 1; i < stack.length; i++) {
            history.pushState({ pointer: i }, '', hashFor(stack[i]))
          }
        })
        .catch((err) => {
          setEntries([{ kind: 'search' }])
          setPointer(0)
          history.replaceState({ pointer: 0 }, '', '#/')
          setLocationError(err instanceof RehydrationError ? err.message
            : "Couldn't open that link — showing search instead.")
        })
    }

    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [entries, pointer, modalOpen])

  // What's new: once per release per profile on this device, when Search (home)
  // has loaded and nothing else is open. It is marked seen as it opens, so a
  // reload never brings it back. A fresh household (nothing logged or saved yet)
  // has nothing to catch up on, so it is marked seen without showing.
  const homeReady = !booting && !bootError && activeProfileId !== null && current.kind === 'search'
  const nothingOpen = !settingsOpen && !markSheet && !profileSheetOpen && !alertsOpen && !whatsNewOpen && !ratingPrompt && ratePastPrompt === null
  useEffect(() => {
    if (!homeReady || !nothingOpen || !release || !activeProfileId) return
    const seenId = getSeenRelease(activeProfileId)
    if (seenId === release.id) return
    const unseen = unseenReleases(seenId)
    markReleaseSeen(activeProfileId, release.id)
    const freshHousehold = getHistory().length === 0 && getSeenBefore().length === 0 && getWatchlist().length === 0
    if (!freshHousehold) {
      otherPromptShown.current = true
      setCatchUp({ releases: unseen, since: RELEASE_NOTES.find((n) => n.id === seenId)?.date })
      setWhatsNewKind(unseen.length > 1 ? 'catchUp' : 'latest')
      setWhatsNewOpen(true)
    }
  }, [homeReady, nothingOpen, activeProfileId, release])

  // The rating prompt: once per app load, on Home, after What's new has had its turn.
  useEffect(() => {
    if (!homeReady || !nothingOpen || !activeProfileId || ratingPromptAsked.current) return
    if (release && getSeenRelease(activeProfileId) !== release.id) return
    ratingPromptAsked.current = true
    const due = pendingRatings(getStoreSnapshot().history, activeProfileId, Date.now())
    if (due.length > 0) { otherPromptShown.current = true; setRatingPrompt(due) }
  }, [homeReady, nothingOpen, activeProfileId, release])

  // The "Rate past films" prompt: once per profile per device, on a Home open where
  // neither What's new nor the rating prompt showed, when 5+ films are unrated.
  useEffect(() => {
    if (!homeReady || !nothingOpen || !activeProfileId || !ratingPromptAsked.current || otherPromptShown.current) return
    if (ratePastPrompted(activeProfileId)) return
    const count = unratedFilms().length
    if (count < RATE_PAST_PROMPT_MIN) return
    markRatePastPrompted(activeProfileId)
    otherPromptShown.current = true
    setRatePastPrompt(count)
  }, [homeReady, nothingOpen, activeProfileId])

  const unratedFilms = () => (activeProfileId ? pastToRate(getStoreSnapshot().history, activeProfileId, Date.now()) : [])

  // The sweep's list is frozen on arrival (from a link, a cold load or Back/Forward) and dropped on leaving,
  // so answers never reshuffle it and a later visit starts from what is unrated then.
  const onRatePast = current.kind === 'ratePast'
  useEffect(() => {
    if (!onRatePast) { setRatePastFilms(null); return }
    if (!booting && activeProfileId) setRatePastFilms((films) => films ?? unratedFilms())
  // eslint-disable-next-line react-hooks/exhaustive-deps -- unratedFilms reads the store snapshot, not state
  }, [onRatePast, booting, activeProfileId])

  const openRatePast = () => navigate({ kind: 'ratePast' })

  /** Skip in the sweep: this film is never asked about again, for this profile. */
  const skipPast = (watch: WatchEntry) => {
    if (!activeProfileId || (watch.ratingPromptDone ?? []).includes(activeProfileId)) return
    void dismissRatingPrompt(activeProfileId, [{ tmdbId: watch.movie.tmdbId, watchedAt: watch.watchedAt }])
      .catch(() => setSaveError(writeError("Couldn't save that — is the Movie Night server still running?")))
      .finally(() => setHistoryVersion((v) => v + 1))
  }

  const watchKey = (w: { movie: { tmdbId: number }; watchedAt: string | null }) => `${w.movie.tmdbId}:${w.watchedAt}`

  /** Saves this profile's rating of one viewing (null clears it). */
  const rate = async (watch: Pick<WatchEntry, 'movie' | 'watchedAt'>, rating: Rating | null) => {
    if (!activeProfileId || !startRate(watchKey(watch))) return
    setSaveError(null)
    try {
      await rateWatch(watch.movie.tmdbId, watch.watchedAt, activeProfileId, rating)
    } catch {
      setSaveError(writeError("Couldn't save that rating — is the Movie Night server still running?"))
    } finally {
      finishRate(watchKey(watch))
      setHistoryVersion((v) => v + 1)
    }
  }

  /** Closing the prompt any way: films still unrated are never asked about again, for this profile. */
  function closeRatingPrompt() {
    const open = ratingPromptRef.current
    ratingPromptRef.current = null
    setRatingPrompt(null)
    if (!open || !activeProfileId) return
    const history = getStoreSnapshot().history
    const unrated = open.filter((w) => {
      const now = history.find((e) => e.movie.tmdbId === w.movie.tmdbId && e.watchedAt === w.watchedAt)
      return now !== undefined && ratingOf(now, activeProfileId) === undefined
    })
    void dismissRatingPrompt(activeProfileId, unrated.map((w) => ({ tmdbId: w.movie.tmdbId, watchedAt: w.watchedAt })))
      // Not saved: the prompt may ask again on a later load, which is harmless.
      .catch(() => {})
      .finally(() => setHistoryVersion((v) => v + 1))
  }

  /** The prompt's rows, read fresh so a tap shows its rating and the other person's. */
  const ratingPromptRows = (ratingPrompt ?? []).map((w) =>
    (getStoreSnapshot().history.find((e) => e.movie.tmdbId === w.movie.tmdbId && e.watchedAt === w.watchedAt) as DatedWatch | undefined) ?? w)

  const pickOf = (tmdbId: number, watchedAt: string) =>
    getStoreSnapshot().history.find((e) => e.movie.tmdbId === tmdbId && e.watchedAt === watchedAt)?.pickedBy

  /**
   * Changes who picked a movie night (the Change sheet, History's pick link and
   * ⋯ menu), then "Now Brian’s pick · Undo". Undo puts back the old pick, or
   * none, through the same in-flight guard as the change.
   */
  const changePick = async (tmdbId: number, watchedAt: string, profileId: string | null, announce = true) => {
    const key = `${tmdbId}:${watchedAt}`
    if (!startRate(key)) return
    const before = pickOf(tmdbId, watchedAt)
    if (before === (profileId ?? undefined)) { finishRate(key); return }
    setSaveError(null)
    try {
      await setPickedBy(tmdbId, watchedAt, profileId)
      if (announce && profileId) {
        const whose = possessive(profileId, activeProfileId, PROFILES)
        showUndo({
          message: whose ? `Now ${whose} pick` : 'Pick changed',
          action: () => { void changePick(tmdbId, watchedAt, before ?? null, false) },
        })
      }
    } catch {
      setSaveError(writeError("Couldn't change whose pick it was — is the Movie Night server still running?"))
    } finally {
      finishRate(key)
      setHistoryVersion((v) => v + 1)
    }
  }

  /**
   * `forceLog`: a ✓ on a watchlist row always means "we watched it" — never
   * an undo, even if the film was also logged earlier this session and then
   * re-added to the list.
   * `seenBefore`: save an undated "Seen before" entry instead of a movie
   * night (the sheet's "Some time ago"), with an Undo toast.
   * `announce`: after logging tonight, show "Tonight’s feature: …" with "Not tonight?"
   * (off when the person just picked Tonight in the sheet).
   * `pick`: record the active profile as the picker (a ✓ tonight). Off on
   * Log a film, whose films aren't picks. `rating`: Log a film's optional rating.
   */
  /** Returns true once the write is saved, false if it was dropped or failed. */
  const toggleWatched = async (
    movie: Movie, via: WatchEntry['discoveredVia'],
    { forceLog = false, seenBefore = false, announce = true, pick = true, rating }: {
      forceLog?: boolean; seenBefore?: boolean; announce?: boolean; pick?: boolean; rating?: Rating
    } = {},
  ): Promise<boolean> => {
    // A second tap while this movie's save is still in flight is dropped
    // entirely, before it can read any state — this is what actually stops
    // the double-log/double-undo race, not anything below.
    if (!startWatchSave(movie.tmdbId)) return false

    const wasLoggedThisSession = !forceLog && loggedThisSession.has(movie.tmdbId)
    // Captured before the write: logWatch takes it off the list server-side.
    const listEntry = wasLoggedThisSession ? null : getWatchlistEntry(movie.tmdbId)
    setSaveError(null)

    // Optimistic: update the session set immediately so the ✓ responds.
    setLogged(movie.tmdbId, !wasLoggedThisSession)
    // Never let the UI claim a save that did not happen.
    const revert = () => setLogged(movie.tmdbId, wasLoggedThisSession)

    try {
      if (wasLoggedThisSession) {
        await undoLastWatch(movie.tmdbId)
        await restoreRemovedOnWatch(movie.tmdbId)
      } else if (seenBefore) {
        // null: the film is already in history (two devices at once) — nothing was saved.
        const ratings = rating && activeProfileId ? { [activeProfileId]: rating } : undefined
        if (!(await markSeenBefore(movie, ratings))) {
          revert()
          setSaveError("That film is already in your history.")
          setHistoryVersion((v) => v + 1)
          return false
        }
        if (listEntry) removedOnWatchRef.current.set(movie.tmdbId, listEntry)
        showUndo({
          message: `${movie.title} goes down as seen before`,
          action: () => { void undoSeenBeforeMark(movie.tmdbId) },
        })
      } else {
        // ✓ records whoever's turn it is (the tapper until the first pick); Change corrects it.
        const picker = pick ? whoseTurn(getStoreSnapshot().history, PROFILES, new Date().toISOString()) ?? activeProfileId ?? undefined : undefined
        const extra: Pick<WatchEntry, 'pickedBy' | 'ratings'> = picker ? { pickedBy: picker } : {}
        if (rating && activeProfileId) extra.ratings = { [activeProfileId]: rating }
        const logged = await logWatch(movie, via, extra)
        if (listEntry) removedOnWatchRef.current.set(movie.tmdbId, listEntry)
        // The runtime only times the rating prompt, so it is looked up after the save:
        // a ✓ never waits for TMDB. Without it the prompt assumes two hours.
        if (picker && logged.watchedAt) {
          const watchedAt = logged.watchedAt
          void getMovieRuntime(movie.tmdbId)
            .then((min) => (min ? setRuntime(movie.tmdbId, watchedAt, min) : undefined))
            .catch(() => { /* No runtime: the two-hour fallback applies. */ })
        }
        if (announce) {
          showUndo({
            message: picker
              ? `Tonight’s feature: ${movie.title} · ${possessive(picker, activeProfileId, PROFILES) ?? 'your'} pick`
              : `Tonight’s feature: ${movie.title}`,
            actionLabel: picker ? 'Change' : 'Not tonight?',
            action: () => setMarkSheet({ movie, via, forceLog, moveFrom: logged.watchedAt ?? undefined }),
          })
        }
      }
      setHistoryVersion((v) => v + 1)
      return true
    } catch {
      revert()
      setSaveError(writeError("Couldn't save that — is the Movie Night server still running?"))
      setHistoryVersion((v) => v + 1)
      return false
    } finally {
      finishWatchSave(movie.tmdbId)
    }
  }

  /**
   * A ✓ on a film card logs tonight at once (or undoes, or logs a rewatch, as
   * ever); the toast's "Not tonight?" is the way out for an old film. On Log a
   * film, whose whole point is films you've already seen, a film with no
   * history asks when instead (the Mark as watched sheet).
   */
  const requestWatched = (
    movie: Movie, via: WatchEntry['discoveredVia'], opts: { forceLog?: boolean } = {},
  ) => {
    if (current.kind === 'logFilm' && watchCount(movie.tmdbId) === 0 && !loggedThisSession.has(movie.tmdbId)) {
      setLogRating(undefined)
      setMarkSheet({ movie, via, forceLog: opts.forceLog ?? false })
      return
    }
    void toggleWatched(movie, via, opts)
  }

  /**
   * The sheet's two rows. Opened by a ✓ on Log a film: close it, then log tonight
   * or save an undated "Seen before". Opened by "Not tonight?" (`moveFrom`):
   * Tonight keeps the watch as logged; Some time ago moves it to Seen before.
   */
  const chooseWhen = ({ movie, via, forceLog, moveFrom }: NonNullable<typeof markSheet>, seenBefore: boolean) => {
    setMarkSheet(null)
    if (moveFrom) {
      if (seenBefore) void moveWatchToSeenBefore(movie, moveFrom)
      return
    }
    // Log a film: not a pick, but it may carry the rating chosen in the sheet.
    void toggleWatched(movie, via, { forceLog, seenBefore, announce: false, pick: false, rating: logRating })
    setLogRating(undefined)
  }

  /**
   * Moves a movie night to Seen before in one write, with Undo (which puts the
   * date back). `latestOfMany`: the film has other movie nights, so say it is
   * the latest watch that moved. The "logged this session" flag is cleared (a
   * later ✓ must not undo the Seen before entry) and Undo puts it back.
   */
  const moveWatchToSeenBefore = async (
    movie: Pick<Movie, 'tmdbId' | 'title'>, watchedAt: string, latestOfMany = false,
  ) => {
    const { tmdbId, title } = movie
    if (!startWatchSave(tmdbId)) return
    setSaveError(null)
    const wasLogged = loggedThisSession.has(tmdbId)
    const inSeenBefore = () => getSeenBefore().some((e) => e.movie.tmdbId === tmdbId)
    try {
      // The toast that offered this can outlive the watch (undone, or deleted elsewhere).
      if (!getHistory().some((e) => e.movie.tmdbId === tmdbId && e.watchedAt === watchedAt)) {
        setSaveError("That watch isn't in History any more.")
        return
      }
      if (inSeenBefore()) {
        setSaveError('That film is already in Seen before.')
        return
      }
      await moveToSeenBefore(tmdbId, watchedAt)
      // Only say it moved if the store agrees (another device may have got there first).
      if (!inSeenBefore()) {
        setSaveError("Couldn't move that — it changed on another device.")
        return
      }
      setLogged(tmdbId, false)
      showUndo({
        message: latestOfMany ? `Moved your latest ${title} watch to Seen before` : `Moved ${title} to Seen before`,
        action: () => { void undoMoveToSeenBefore(tmdbId, watchedAt, wasLogged) },
      })
    } catch {
      setSaveError(writeError("Couldn't save that — is the Movie Night server still running?"))
    } finally {
      finishWatchSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }

  /** Undo for a move: the undated entry gets its original date back, and the session flag as it was. */
  const undoMoveToSeenBefore = async (tmdbId: number, watchedAt: string, wasLogged: boolean) => {
    if (!startWatchSave(tmdbId)) return
    setSaveError(null)
    try {
      await setSeenBeforeDate(tmdbId, watchedAt)
      setLogged(tmdbId, wasLogged)
    } catch {
      setSaveError(writeError("Couldn't undo that — is the Movie Night server still running?"))
    } finally {
      finishWatchSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }

  /** Undo for "Some time ago": removes that undated entry and puts back the watchlist entry the mark took off. */
  const undoSeenBeforeMark = async (tmdbId: number) => {
    if (!startWatchSave(tmdbId)) return
    setLogged(tmdbId, false)
    try {
      await unmarkSeenBefore(tmdbId)
      await restoreRemovedOnWatch(tmdbId)
    } catch {
      setLogged(tmdbId, true)
      setSaveError(writeError("Couldn't undo that — is the Movie Night server still running?"))
    } finally {
      finishWatchSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }

  /**
   * Puts back a watchlist entry that this session's ✓ removed. Its own
   * try/catch: the undo itself has already succeeded by the time this runs,
   * so a failure here must not make toggleWatched revert the ✓ as if the
   * undo hadn't happened.
   */
  const restoreRemovedOnWatch = async (tmdbId: number) => {
    const entry = removedOnWatchRef.current.get(tmdbId)
    if (!entry) return
    removedOnWatchRef.current.delete(tmdbId)
    try {
      await restoreToWatchlist(entry)
    } catch {
      setSaveError("Undid the watch, but couldn't put it back on the watchlist.")
    }
  }

  const onWatchlistNow = (tmdbId: number): boolean =>
    watchlistOverride.get(tmdbId) ?? isOnWatchlist(tmdbId)

  /** Resolves true once the store has the change, false if it was skipped or failed. */
  const setOnWatchlist = async (movie: Movie | WatchEntry['movie'], target: boolean): Promise<boolean> => {
    const { tmdbId } = movie
    if (!startWatchlistSave(tmdbId)) return false
    setSaveError(null)
    setWatchlistOverride((prev) => new Map(prev).set(tmdbId, target))

    try {
      if (target) {
        await addToWatchlist(movie, activeProfileId ?? PROFILES[0].id)
        void saveWatchlistRuntime(tmdbId).then(() => setHistoryVersion((v) => v + 1))
      } else await removeFromWatchlist(tmdbId)
      // A manual change supersedes any pending "undo ✓ restores it".
      removedOnWatchRef.current.delete(tmdbId)
      return true
    } catch {
      setSaveError(writeError("Couldn't save that — is the Movie Night server still running?"))
      return false
    } finally {
      // Drop the overlay either way: on success the store now agrees with
      // it, on failure the store's unchanged answer is the truth.
      setWatchlistOverride((prev) => {
        const next = new Map(prev)
        next.delete(tmdbId)
        return next
      })
      finishWatchlistSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }

  const toggleWatchlist = (movie: Movie) => setOnWatchlist(movie, !onWatchlistNow(movie.tmdbId))
  const removeWatchlistEntry = async (entry: WatchlistEntry) => {
    if (!(await setOnWatchlist(entry.movie, false))) return
    showUndo({
      message: `Removed ${entry.movie.title}`,
      // Puts it back exactly as it was: same "added by", same addedAt.
      action: async () => {
        const { tmdbId } = entry.movie
        // Same in-flight guard as the bookmark, so Undo and a quick re-tap can't race.
        if (!startWatchlistSave(tmdbId)) return
        try {
          await restoreToWatchlist(entry)
        } catch {
          setSaveError("Couldn't put that back on the watchlist.")
        } finally {
          finishWatchlistSave(tmdbId)
          setHistoryVersion((v) => v + 1)
        }
      },
    })
  }
  /**
   * Prune card's Remove: takes every watched film off the list at once, with
   * one Undo that puts them all back as they were.
   */
  const removeWatchedFromWatchlist = async (entries: WatchlistEntry[]) => {
    // In parallel: the store server compare-and-swaps each op, and the client
    // ignores an older response (see adopt in data/store.ts), so none is lost.
    const saved = await Promise.all(entries.map((entry) => setOnWatchlist(entry.movie, false)))
    const removed = entries.filter((_, i) => saved[i])
    if (removed.length === 0) return
    showUndo({
      message: removed.length === 1 ? `Removed ${removed[0].movie.title}` : `Removed ${removed.length} films`,
      action: async () => {
        // Settle all before refreshing, so the list redraws once every restore has
        // landed; the same in-flight guard as a single Undo stops a re-tap racing it.
        const results = await Promise.allSettled(removed.map(async (e) => {
          const { tmdbId } = e.movie
          if (!startWatchlistSave(tmdbId)) return
          try { await restoreToWatchlist(e) } finally { finishWatchlistSave(tmdbId) }
        }))
        if (results.some((r) => r.status === 'rejected')) setSaveError("Couldn't put those back on the watchlist.")
        setHistoryVersion((v) => v + 1)
      },
    })
  }
  /** Review sheet's Keep: the film stays, and its six months start again. */
  const keepWatchlistEntry = async (entry: WatchlistEntry) => {
    const { tmdbId } = entry.movie
    if (!startWatchlistSave(tmdbId)) return
    try {
      await keepOnWatchlist(tmdbId)
    } catch {
      setSaveError("Couldn't save that. Try again.")
    } finally {
      finishWatchlistSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }
  /**
   * Looks up a Watchlist film's runtime for Pick for us's length chips, after
   * the add is saved: adding never waits for TMDB. A failure leaves it unknown
   * (it always passes the filter) and it is tried again next time Pick opens.
   */
  const saveWatchlistRuntime = async (tmdbId: number): Promise<void> => {
    try {
      await setWatchlistRuntime(tmdbId, await getMovieRuntime(tmdbId))
    } catch {
      // Left unknown: it fits every length filter, and is looked up again next time.
    }
  }

  /** Fills in runtimes for films saved before they were recorded (Pick for us filters on them). */
  const fillMissingRuntimes = () => {
    // Skips lookups still in flight from an earlier open.
    const missing = getWatchlist().filter((e) => e.runtimeMin === undefined && !runtimeLookups.current.has(e.movie.tmdbId))
    missing.forEach((e) => runtimeLookups.current.add(e.movie.tmdbId))
    if (missing.length > 0) {
      // A failed lookup or save leaves it unknown, and it is tried again next open.
      void (async () => {
        await Promise.all(missing.map(async (e) => {
          try { await setWatchlistRuntime(e.movie.tmdbId, await getMovieRuntime(e.movie.tmdbId)) } catch { /* tried again next open */ }
        }))
        missing.forEach((e) => runtimeLookups.current.delete(e.movie.tmdbId))
        setHistoryVersion((v) => v + 1)
      })()
    }
  }
  const openPickForUs = () => { setPickOpen(true); fillMissingRuntimes() }
  const openSwipeTogether = () => { setSwipeOpen(true); fillMissingRuntimes() }

  /** Watchlist films on the household's services or in a shared Plex library; null while the lookups answer. */
  const streamableWatchlist = () =>
    pickStreaming && streamableOnly(visibleWatchlist, pickStreaming, getEnabledServices(), new Set([...pickPlex].filter(([, f]) => !f.stale).map(([id]) => id)))

  const markWatchlistWatched = (entry: WatchlistEntry) =>
    requestWatched(asMovie(entry.movie), null, { forceLog: true })
  const isWatchlistPending = (tmdbId: number) => pendingWatchlist.has(tmdbId)

  /* Rewind: "Mark as watched" records a dated-less "seen before" entry, with Undo. */
  const toggleSeenBefore = async (film: RewindFilm, availability: Movie['availability'] | undefined) => {
    const { tmdbId, title } = film
    const isSeen = getSeenBefore().some((e) => e.movie.tmdbId === tmdbId)
    if (watchCount(tmdbId) > 0 && !isSeen) return // a dated movie night: not Rewind's to undo
    if (!startWatchSave(tmdbId)) return
    setSaveError(null)
    try {
      if (isSeen) {
        await unmarkSeenBefore(tmdbId)
      } else {
        await markSeenBefore(rewindMovie(film, availability))
        showUndo({
          message: `${title} is in the books`,
          action: () => {
            unmarkSeenBefore(tmdbId)
              .catch(() => setSaveError(writeError("Couldn't undo that — is the Movie Night server still running?")))
              .finally(() => setHistoryVersion((v) => v + 1))
          },
        })
      }
    } catch {
      setSaveError(writeError("Couldn't save that — is the Movie Night server still running?"))
    } finally {
      finishWatchSave(tmdbId)
      setHistoryVersion((v) => v + 1)
    }
  }

  const cancelWatchingTonight = async (entry: WatchingEntry) => {
    const key = `${entry.profileId}:${entry.movie.tmdbId}`

    if (!startCancel(key)) return
    setWatchingError(null)

    // Optimistic: the row should disappear the instant it's tapped, not
    // once the round trip to the store completes.
    setOptimisticallyCancelled((prev) => new Set(prev).add(key))

    try {
      await cancelWatching(entry.profileId, entry.movie.tmdbId)
      setHistoryVersion((v) => v + 1)
    } catch {
      // Revert: never let the UI claim a save that did not happen.
      setOptimisticallyCancelled((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
      setWatchingError(writeError("Couldn't save that — is the Movie Night server still running?"))
    } finally {
      finishCancel(key)
    }
  }

  // Any profile currently (or optimistically, about to be) watching this
  // film tonight. Recomputed on every render, including the ones forced by
  // `historyVersion` bumps after a store write — the same mechanism
  // `watchCount` relies on for its own freshness.
  const watchingLabelFor = (tmdbId: number): string | null => {
    const isWatching = getNowWatching().some((e) => e.movie.tmdbId === tmdbId)
    return isWatching ? 'Watching tonight' : null
  }

  // Optimistic removals vanish at once; the store's own list otherwise.
  const visibleWatchlist = getWatchlist().filter((e) => watchlistOverride.get(e.movie.tmdbId) !== false)

  if (session === 'checking') {
    return <div className="app"><p className="empty">Loading…</p></div>
  }

  if (session === 'locked') {
    return <PasscodeGate onUnlocked={() => setSession('unlocked')} />
  }

  if (booting) {
    return <div className="app"><p className="empty">Loading your history…</p></div>
  }

  if (bootError) {
    return (
      <div className="app">
        <div className="error" role="alert">
          <p>{bootError}</p>
          <p>Make sure <code>npm run dev</code> is still running on the Mac.</p>
          <Button onClick={() => setBootAttempt((a) => a + 1)}>Try again</Button>
        </div>
      </div>
    )
  }

  // No profile chosen yet for this device — ask before showing the
  // homepage, rather than letting search/recommendations render with no
  // one attributed. Reuses selectProfile, so confirming here is the exact
  // same state/localStorage write as tapping a topbar chip, just forced up
  // front instead of left optional.
  if (!activeProfileId) {
    return <ProfileGate profiles={PROFILES} onSelect={selectProfile} />
  }

  // The Scores sheet opens from cards on any screen, so its host wraps them all.
  const app = (
    <div className="app">
      <TopBar
        showBack={pointer > 0}
        backLabel={pointer > 0 ? backLabelFor(entries[pointer - 1]) : undefined}
        onBack={goBack}
        profile={PROFILES.find((p) => p.id === activeProfileId) ?? PROFILES[0]}
        onSwitchProfile={() => setProfileSheetOpen(true)}
        onSettings={() => setSettingsOpen(true)}
        onAlerts={() => setAlertsOpen((o) => !o)}
        hasAlerts={alerts.length > 0}
      />

      {offline && <OfflineBanner />}
      {saveError && <div className="error" role="alert">{saveError}</div>}
      {watchingError && <div className="error" role="alert">{watchingError}</div>}
      {locationError && <div className="error" role="alert">{locationError}</div>}

      {settingsOpen && (
        <Lazy sheet>
          <SettingsSheet
            onClose={() => setSettingsOpen(false)}
            onWhatsNew={() => { whatsNewFromSettings.current = true; setSettingsOpen(false); setWhatsNewKind('everything'); setWhatsNewOpen(true) }}
            onPlexDisconnected={(undo) => showUndo({ message: 'Disconnected Plex', action: undo })}
          />
        </Lazy>
      )}
      {whatsNewOpen && release && (
        <WhatsNewSheet
          kind={whatsNewKind}
          releases={whatsNewKind === 'everything' ? RELEASE_NOTES : whatsNewKind === 'catchUp' ? catchUp.releases : [release]}
          since={catchUp.since}
          onClose={closeWhatsNew}
        />
      )}
      {profileSheetOpen && (
        <OptionSheet
          title="Who's watching"
          options={PROFILES.map((p) => ({ value: p.id, label: p.name }))}
          selected={activeProfileId}
          onSelect={selectProfile}
          onClose={() => setProfileSheetOpen(false)}
        />
      )}

      {ratingPrompt && (
        <RatingSheet
          watches={ratingPromptRows}
          me={activeProfileId}
          profiles={PROFILES}
          onRate={(w, r) => { void rate(w, r) }}
          onClose={closeRatingPrompt}
          isPending={(w) => pendingRate.has(watchKey(w))}
        />
      )}
      {ratePastPrompt !== null && (
        <RatePastPrompt
          count={ratePastPrompt}
          onStart={() => { setRatePastPrompt(null); openRatePast() }}
          onClose={() => setRatePastPrompt(null)}
        />
      )}
      {pickOpen && (() => {
        const streamable = streamableWatchlist()
        const { films, owner } = pickPool(streamable ?? [], whoseTurn(getStoreSnapshot().history, PROFILES))
        const who = owner === null ? null : possessive(owner, activeProfileId, PROFILES)
        return (
          <PickSheet
            films={films}
            plex={pickPlex}
            checking={streamable === null}
            watchlistEmpty={visibleWatchlist.length === 0}
            initialFilter={rememberedLength(getStoreSnapshot().history.length)}
            onFilterChange={(f) => rememberLength(f, getStoreSnapshot().history.length)}
            weightOf={tasteWeightOf(getStoreSnapshot().history, PROFILES.map((p) => p.id), cachedGenres)}
            sourceLabel={who ? `${who} Watchlist` : 'the Watchlist'}
            savedBy={(id) => (id === activeProfileId ? 'you' : profileName(id))}
            onWatch={(entry) => { setPickOpen(false); markWatchlistWatched(entry) }}
            onClose={() => setPickOpen(false)}
          />
        )
      })()}
      {swipeOpen && (() => {
        const streamable = streamableWatchlist()
        return (
          <SwipeSheet
            deck={streamable && buildDeck(streamable, (e) => entryBlend(e, getRtScores, getCachedScores).overall)}
            profiles={PROFILES}
            plex={pickPlex}
            onWatch={(entry) => { setSwipeOpen(false); markWatchlistWatched(entry) }}
            onPickForUs={() => { setSwipeOpen(false); openPickForUs() }}
            onClose={() => setSwipeOpen(false)}
          />
        )
      })()}
      {againOpen && (
        <WatchAgainSheet
          films={againFilms}
          onOpen={(movie) => { setAgainOpen(false); navigate({ kind: 'cast', movie: { ...movie, popularity: 0, availability: { streaming: [], rent: [] }, overview: null } }) }}
          onClose={() => setAgainOpen(false)}
        />
      )}
      {markSheet && (() => {
        // Opened from Change (a logged movie night): Whose pick?, if this watch has one.
        const night = markSheet.moveFrom
          ? getStoreSnapshot().history.find((e) => e.movie.tmdbId === markSheet.movie.tmdbId && e.watchedAt === markSheet.moveFrom)
          : undefined
        return (
        <MarkWatchedSheet
          movie={markSheet.movie}
          pick={night && markSheet.moveFrom && (night.pickedBy !== undefined || markSheet.pickOnly) ? {
            profiles: PROFILES,
            selected: night.pickedBy,
            hint: pickHint(whoseTurn(getStoreSnapshot().history, PROFILES, markSheet.moveFrom), activeProfileId, PROFILES),
            help: !markSheet.pickOnly ? undefined : night.pickedBy !== undefined
              ? 'Saves straight away. Changes Whose turn? and Your year.'
              : 'No pick was recorded for this night. Saves straight away.',
            onSelect: (id) => { void changePick(markSheet.movie.tmdbId, markSheet.moveFrom!, id) },
          } : undefined}
          rating={markSheet.moveFrom ? undefined : { value: logRating, onChange: (r) => setLogRating(r ?? undefined) }}
          tonightTicked={Boolean(markSheet.moveFrom)}
          showWhen={!markSheet.pickOnly}
          onTonight={() => chooseWhen(markSheet, false)}
          onEarlier={() => chooseWhen(markSheet, true)}
          onClose={() => setMarkSheet(null)}
        />
        )
      })()}

      {alertsOpen && (
        <AlertsPanel
          alerts={alerts}
          onClose={() => setAlertsOpen(false)}
          onOpen={(a) => { setAlertsOpen(false); navigate({ kind: 'cast', movie: alertMovie(a) }) }}
          onWatchTonight={(a) => {
            // Already logged this session: just clear the alert. Otherwise clear it only once the watch is saved.
            if (loggedThisSession.has(a.tmdbId)) { dropAlerts([a.id]); return }
            void toggleWatched(alertMovie(a), null, { forceLog: true, announce: false }).then((saved) => { if (saved) dropAlerts([a.id]) })
          }}
          onDismiss={(a) => dropAlerts([a.id])}
          onClearAll={() => dropAlerts()}
          isPending={(tmdbId) => pendingWatch.has(tmdbId)}
        />
      )}
      <div hidden={alertsOpen}>
      {(current.kind === 'search' || current.kind === 'logFilm') && (
        <SearchScreen
          // Remount between Search and Log a film: each keeps its own query and results.
          key={current.kind}
          mode={current.kind === 'logFilm' ? 'log' : 'search'}
          turnMessage={turnLine(whoseTurn(getStoreSnapshot().history, PROFILES), activeProfileId, PROFILES)}
          onPickForUs={visibleWatchlist.length > 0 ? openPickForUs : undefined}
          onSwipeTogether={visibleWatchlist.length >= MIN_DECK ? openSwipeTogether : undefined}
          onWatchAgain={againCandidates.length > 0 ? () => setAgainOpen(true) : undefined}
          onOpenMovie={(movie) => navigate({ kind: 'cast', movie })}
          watchCountFor={watchCount}
          isPending={(tmdbId) => pendingWatch.has(tmdbId)}
          onToggleWatched={(movie) => requestWatched(movie, null)}
          watchingLabelFor={watchingLabelFor}
          activeProfileId={activeProfileId}
          watchlist={visibleWatchlist}
          profileName={profileName}
          onOpenWatchlist={() => navigate({ kind: 'watchlist' })}
          onToggleWatchlist={toggleWatchlist}
          onRemoveFromWatchlist={removeWatchlistEntry}
          onMarkWatchlistWatched={markWatchlistWatched}
          isWatchlistPending={isWatchlistPending}
        />
      )}
      {current.kind === 'cast' && (
        <Lazy>
          <CastScreen
            movie={current.movie}
            watchedCount={watchCount(current.movie.tmdbId)}
            pending={pendingWatch.has(current.movie.tmdbId)}
            onToggleWatched={(m) => requestWatched(m, null)}
            onOpenActor={(actor) =>
              navigate({ kind: 'filmography', actor, fromMovie: current.movie })}
            watchingLabel={watchingLabelFor(current.movie.tmdbId)}
            onToggleWatchlist={toggleWatchlist}
            onWatchlist={onWatchlistNow(current.movie.tmdbId)}
            watchlistPending={isWatchlistPending(current.movie.tmdbId)}
            yourRating={(() => {
              const watch = latestWatch(getStoreSnapshot().history, current.movie.tmdbId)
              return {
                watch,
                me: activeProfileId,
                profiles: PROFILES,
                onRate: (r: Rating | null) => { if (watch) void rate(watch, r) },
                pending: watch ? pendingRate.has(watchKey(watch)) : false,
              }
            })()}
          />
        </Lazy>
      )}
      {current.kind === 'filmography' && (
        <Lazy>
          <FilmographyScreen
            actor={current.actor}
            fromMovie={current.fromMovie}
            watchCountFor={watchCount}
            isPending={(tmdbId) => pendingWatch.has(tmdbId)}
            onOpenMovie={(movie) => navigate({ kind: 'cast', movie })}
            onToggleWatched={(movie) =>
              requestWatched(movie, {
                fromMovie: { tmdbId: current.fromMovie.tmdbId, title: current.fromMovie.title },
                viaActor: { tmdbId: current.actor.tmdbId, name: current.actor.name },
              })}
            watchingLabelFor={watchingLabelFor}
            onToggleWatchlist={toggleWatchlist}
            isOnWatchlist={onWatchlistNow}
            isWatchlistPending={isWatchlistPending}
          />
        </Lazy>
      )}
      {current.kind === 'history' && (
        <HistoryScreen
          onOpenMovie={(movie) =>
            navigate({ kind: 'cast', movie: { ...movie, popularity: 0, availability: { streaming: [], rent: [] }, overview: null } })
          }
          onCancelWatching={cancelWatchingTonight}
          hiddenWatches={hiddenWatches}
          onDeleteWatch={deleteWatchWithUndo}
          onOpenSeenBefore={() => navigate({ kind: 'seenBefore' })}
          onAddFilm={() => navigate({ kind: 'logFilm' })}
          onMoveToSeenBefore={(entry, count) => { void moveWatchToSeenBefore(entry.movie, entry.watchedAt, count > 1) }}
          rating={{
            me: activeProfileId,
            profiles: PROFILES,
            onRate: (entry, r) => { void rate(entry, r) },
            isPending: (entry) => pendingRate.has(watchKey(entry)),
          }}
          ratePastCount={unratedFilms().length}
          onRatePast={openRatePast}
          onChangePick={(entry) => setMarkSheet({ movie: asMovie(entry.movie), via: entry.discoveredVia, forceLog: false, moveFrom: entry.watchedAt, pickOnly: true })}
          optimisticallyCancelled={optimisticallyCancelled}
          cancellingKeys={pendingCancel}
        />
      )}
      {current.kind === 'ratePast' && activeProfileId && ratePastFilms && (
        <Lazy>
          <RatePastScreen
            films={ratePastFilms.map((w) => freshWatch(getStoreSnapshot().history, w))}
            me={activeProfileId}
            profiles={PROFILES}
            onRate={(w, r) => { void rate(w, r) }}
            onSkip={skipPast}
            onDone={() => { if (entries[pointer - 1]?.kind === 'history') goBack(); else selectTab('history') }}
            isPending={(w) => pendingRate.has(watchKey(w))}
          />
        </Lazy>
      )}
      {current.kind === 'watchlist' && (
        <WatchlistScreen
          entries={visibleWatchlist}
          profiles={PROFILES}
          profileName={profileName}
          onOpenMovie={(movie) => navigate({ kind: 'cast', movie: asMovie(movie) })}
          onMarkWatched={markWatchlistWatched}
          onRemove={removeWatchlistEntry}
          history={getStoreSnapshot().history}
          onRemoveWatched={removeWatchedFromWatchlist}
          onKeep={keepWatchlistEntry}
          isPending={(tmdbId) => pendingWatch.has(tmdbId) || pendingWatchlist.has(tmdbId)}
        />
      )}
      </div>
      <TabBar
        current={tabFor(current)}
        onSelect={selectTab}
      />
      {current.kind === 'seenBefore' && (
        <SeenBeforeScreen
          version={historyVersion}
          onUnmark={(entry) => {
            void unmarkSeenBefore(entry.movie.tmdbId)
              .then(() => showUndo({
                message: `Unmarked ${entry.movie.title}`,
                action: () => {
                  restoreWatch(entry)
                    .catch(() => setSaveError(writeError("Couldn't undo that — is the Movie Night server still running?")))
                    .finally(() => setHistoryVersion((v) => v + 1))
                },
              }))
              .catch(() => setSaveError(writeError("Couldn't save that — is the Movie Night server still running?")))
              .finally(() => setHistoryVersion((v) => v + 1))
          }}
          onAddDate={(entry, date) => {
            // Noon local time, so the date can't slip a day across time zones.
            void setSeenBeforeDate(entry.movie.tmdbId, new Date(`${date}T12:00:00`).toISOString())
              .catch(() => setSaveError(writeError("Couldn't save that — is the Movie Night server still running?")))
              .finally(() => setHistoryVersion((v) => v + 1))
          }}
        />
      )}
      {current.kind === 'rewind' && (
        <Lazy>
          <RewindScreen
            onOpenYear={(year) => navigate({ kind: 'rewindYear', year })}
            history={getStoreSnapshot().history}
            onOpenYourYear={(year) => navigate({ kind: 'yourYear', year })}
          />
        </Lazy>
      )}
      {current.kind === 'yourYear' && (
        <Lazy>
          <YourYearScreen
            year={current.year}
            history={getStoreSnapshot().history}
            profiles={PROFILES}
            onChangeYear={(year) => replace({ kind: 'yourYear', year })}
            onOpenFilm={(movie) => navigate({ kind: 'cast', movie: asMovie(movie) })}
          />
        </Lazy>
      )}
      {current.kind === 'rewindYear' && (
        <Lazy>
          <RewindYearScreen
            year={current.year}
            version={historyVersion}
            onBackToRewind={() => navigate({ kind: 'rewind' })}
            onOpenFilm={(film) => navigate({ kind: 'cast', movie: rewindMovie(film) })}
            isOnWatchlist={onWatchlistNow}
            onToggleWatchlist={(film, a) => {
              const adding = !onWatchlistNow(film.tmdbId)
              const movie = rewindMovie(film, a)
              void setOnWatchlist(movie, adding).then((saved) => {
                if (saved && adding) showUndo({ message: `Coming soon: ${film.title} is on the watchlist`, action: () => { void setOnWatchlist(movie, false) } })
              })
            }}
            onToggleWatched={(film, a) => { void toggleSeenBefore(film, a) }}
            isPending={(tmdbId) => pendingWatch.has(tmdbId) || pendingWatchlist.has(tmdbId)}
          />
        </Lazy>
      )}
      {toast && <Toast message={toast.message} actionLabel={toast.actionLabel} onAction={() => settleToast('action')} onHold={holdToast} />}
      <Analytics />
    </div>
  )
  return <ScoresSheetHost>{app}</ScoresSheetHost>
}
