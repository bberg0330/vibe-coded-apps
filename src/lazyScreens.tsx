import { Component, Suspense, lazy, type ReactNode } from 'react'
import { ErrorRetry } from './components/ErrorRetry'

/**
 * The screens and sheets most visits never open, split into their own files so the first load
 * carries only Search, History and Watchlist. Each is fetched on first use, and `preloadScreens`
 * fetches them all once the app is idle: that keeps taps instant and, with the service worker
 * caching /assets, keeps them working offline.
 */
const loaders = {
  cast: () => import('./screens/CastScreen'),
  filmography: () => import('./screens/FilmographyScreen'),
  rewind: () => import('./screens/RewindScreen'),
  rewindYear: () => import('./screens/RewindYearScreen'),
  yourYear: () => import('./screens/YourYearScreen'),
  ratePast: () => import('./screens/RatePastScreen'),
  settings: () => import('./screens/SettingsSheet'),
}

export const CastScreen = lazy(() => loaders.cast().then((m) => ({ default: m.CastScreen })))
export const FilmographyScreen = lazy(() => loaders.filmography().then((m) => ({ default: m.FilmographyScreen })))
export const RewindScreen = lazy(() => loaders.rewind().then((m) => ({ default: m.RewindScreen })))
export const RewindYearScreen = lazy(() => loaders.rewindYear().then((m) => ({ default: m.RewindYearScreen })))
export const YourYearScreen = lazy(() => loaders.yourYear().then((m) => ({ default: m.YourYearScreen })))
export const RatePastScreen = lazy(() => loaders.ratePast().then((m) => ({ default: m.RatePastScreen })))
export const SettingsSheet = lazy(() => loaders.settings().then((m) => ({ default: m.SettingsSheet })))

/** Fetches every split-out screen. Failures are ignored here: opening the screen reports them. */
export function preloadScreens(): Promise<void> {
  return Promise.all(Object.values(loaders).map((load) => load().catch(() => undefined))).then(() => undefined)
}

/** Runs `preloadScreens` when the browser is idle (or shortly after, where it has no idle callback). */
export function preloadScreensWhenIdle(): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(() => { void preloadScreens() })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(() => { void preloadScreens() }, 2000)
  return () => clearTimeout(id)
}

class ChunkBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    // A screen file that won't load is usually an old tab after a new release: a reload fetches the new one.
    if (this.state.failed) {
      return <ErrorRetry message="Couldn't load this screen." onRetry={() => window.location.reload()} />
    }
    return this.props.children
  }
}

/** Wraps a split-out screen: a quiet placeholder while it loads, a retry if it can't. `sheet` shows nothing while loading. */
export function Lazy({ children, sheet = false }: { children: ReactNode; sheet?: boolean }) {
  return (
    <ChunkBoundary>
      <Suspense fallback={sheet ? null : <p className="empty">Loading…</p>}>{children}</Suspense>
    </ChunkBoundary>
  )
}
