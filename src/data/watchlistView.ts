import type { ServiceKey, WatchlistEntry } from '../types'
import { blend, movieBlend, scoreDataScores, type Blend } from './scoreBlend'
import type { RtScoreData, ScoreData } from './scores'

/**
 * How the Watchlist screen is sorted and filtered. Purely a view: the stored
 * list never changes, and the homescreen's Up next ignores it.
 */
export type WatchlistSort = 'newest' | 'oldest' | 'critic' | 'audience' | 'title' | 'year'

export const SORT_LABELS: Record<WatchlistSort, string> = {
  newest: 'Newest added',
  oldest: 'Oldest added',
  critic: 'Critic score',
  audience: 'Audience score',
  title: 'Title A–Z',
  year: 'Release year',
}

export const SORT_ORDER = Object.keys(SORT_LABELS) as WatchlistSort[]

export type WatchlistView = {
  sort: WatchlistSort
  /** A profile id, or null for everyone. */
  addedBy: string | null
  onOurServices: boolean
  /** One genre name, or null for any. */
  genre: string | null
  hasCriticScore: boolean
}

export const DEFAULT_VIEW: WatchlistView = {
  sort: 'newest', addedBy: null, onOurServices: false, genre: null, hasCriticScore: false,
}

/**
 * What TMDB says about a film beyond what the list stores. A field is
 * undefined until its lookup answers (or if it failed).
 */
/** `onPlex`: in a Plex library shared with the household, which counts as one of our services. */
export type FilmFacts = { streaming?: ServiceKey[]; genres?: string[]; onPlex?: boolean }

export function isFiltered(view: WatchlistView): boolean {
  return view.addedBy !== null || view.onOurServices || view.genre !== null || view.hasCriticScore
}

/**
 * What `applyView` needs loaded before its rows settle for this view: TMDB facts for the
 * services and genre filters, and scores for the Critic and Audience sorts and the score filter.
 */
export function viewNeeds(view: WatchlistView): { facts: boolean; scores: boolean } {
  return {
    facts: view.onOurServices || view.genre !== null,
    scores: view.sort === 'critic' || view.sort === 'audience' || view.hasCriticScore,
  }
}

export function clearFilters(view: WatchlistView): WatchlistView {
  return { ...DEFAULT_VIEW, sort: view.sort }
}

/** An entry's score blends: the live OMDb answer when there is one, else the copy saved with the film. */
export function entryBlend(
  e: WatchlistEntry,
  rtFor: (tmdbId: number) => RtScoreData | null,
  omdbFor: (tmdbId: number) => ScoreData | undefined,
): Blend {
  const live = omdbFor(e.movie.tmdbId)
  const rt = rtFor(e.movie.tmdbId)
  return live ? blend(scoreDataScores({ ...live, rt })) : movieBlend(e.movie, rt)
}

/**
 * Filters (all must match) then sorts. `entries` must be newest-added first:
 * the sort is stable, so ties keep that order.
 *
 * A film whose TMDB answer hasn't arrived is kept by the services and genre
 * filters rather than flickering out and back in as lookups land.
 *
 * Critic and Audience sort by the critics' and audiences' blends (scoreBlend.ts), so they need
 * each film's Rotten Tomatoes scores from `rtFor`; without them they fall back to Metacritic and IMDb.
 * Metacritic and IMDb come from `omdbFor`, the film's current full OMDb answer, when there is one:
 * the copy an entry saved when it was added goes stale (and is empty for a film added before OMDb answered).
 */
export function applyView(
  entries: WatchlistEntry[],
  view: WatchlistView,
  facts: ReadonlyMap<number, FilmFacts>,
  enabledServices: ServiceKey[],
  rtFor: (tmdbId: number) => RtScoreData | null = () => null,
  omdbFor: (tmdbId: number) => ScoreData | undefined = () => undefined,
): WatchlistEntry[] {
  const blends = new Map<number, Blend>(entries.map((e) => [e.movie.tmdbId, entryBlend(e, rtFor, omdbFor)]))
  const blendOf = (e: WatchlistEntry) => blends.get(e.movie.tmdbId)!
  const filtered = entries.filter((e) => {
    const f = facts.get(e.movie.tmdbId)
    if (view.addedBy !== null && e.profileId !== view.addedBy) return false
    // Any critic score counts: the Tomatometer or Metacritic.
    if (view.hasCriticScore && blendOf(e).critics === null) return false
    if (view.onOurServices && f?.streaming && !f.onPlex && !f.streaming.some((k) => enabledServices.includes(k))) return false
    if (view.genre !== null && f?.genres && !f.genres.includes(view.genre)) return false
    return true
  })

  const byNumberDesc = (pick: (e: WatchlistEntry) => number | null | undefined) =>
    (a: WatchlistEntry, b: WatchlistEntry) => {
      const x = pick(a), y = pick(b)
      const hasX = typeof x === 'number', hasY = typeof y === 'number'
      // No score / no year always sorts last.
      if (!hasX || !hasY) return hasX === hasY ? 0 : hasX ? -1 : 1
      return y - x
    }

  switch (view.sort) {
    case 'newest': return filtered
    case 'oldest': return [...filtered].reverse()
    case 'critic': return [...filtered].sort(byNumberDesc((e) => blendOf(e).critics))
    case 'audience': return [...filtered].sort(byNumberDesc((e) => blendOf(e).audience))
    case 'year': return [...filtered].sort(byNumberDesc((e) => e.movie.year))
    case 'title': return [...filtered].sort((a, b) =>
      a.movie.title.localeCompare(b.movie.title, undefined, { sensitivity: 'base' }))
  }
}

/** Genres present on the list, with how many films have each, alphabetical. */
export function genreCounts(
  entries: WatchlistEntry[], facts: ReadonlyMap<number, FilmFacts>,
): { genre: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const e of entries) {
    for (const g of facts.get(e.movie.tmdbId)?.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1)
  }
  return [...counts].map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => a.genre.localeCompare(b.genre))
}

const STORAGE_KEY = 'mn.watchlistView'

/** This device's last view. Anything missing or invalid falls back to the default. */
export function loadView(): WatchlistView {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<WatchlistView> | null
    if (!raw || typeof raw !== 'object') return DEFAULT_VIEW
    return {
      sort: SORT_ORDER.includes(raw.sort as WatchlistSort) ? raw.sort as WatchlistSort : DEFAULT_VIEW.sort,
      addedBy: typeof raw.addedBy === 'string' ? raw.addedBy : null,
      onOurServices: raw.onOurServices === true,
      genre: typeof raw.genre === 'string' ? raw.genre : null,
      hasCriticScore: raw.hasCriticScore === true,
    }
  } catch {
    return DEFAULT_VIEW
  }
}

export function saveView(view: WatchlistView): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(view))
  } catch {
    // Private mode or storage full: the view just won't persist.
  }
}
