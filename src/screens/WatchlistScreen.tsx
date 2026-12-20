import { useEffect, useMemo, useState } from 'react'
import { getMovieGenres, getWatchProviders } from '../api/tmdb'
import { getEnabledServices } from '../data/providers'
import {
  SORT_LABELS, SORT_ORDER, applyView, clearFilters, genreCounts, isFiltered, loadView, saveView,
  type FilmFacts, type WatchlistSort, type WatchlistView,
} from '../data/watchlistView'
import { OptionSheet } from '../components/OptionSheet'
import { WatchlistControls } from '../components/WatchlistControls'
import { WatchlistRow } from '../components/WatchlistRow'
import { usePlexFilms } from '../hooks/usePlexFilms'
import { useOmdbScoresFor, useRtScoresFor } from '../hooks/useFilmScores'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { hasRtAnswer } from '../data/scores'
import { WATCHLIST_ROUTE_KEY } from '../router'
import type { Profile } from '../data/profiles'
import type { ServiceKey, WatchEntry, WatchlistEntry } from '../types'
import { PruneCard } from '../components/PruneCard'
import { ReviewSheet } from '../components/ReviewSheet'
import { staleOnWatchlist, watchedOnWatchlist } from '../data/watchlistPrune'

type Props = {
  /** Most recently added first. */
  entries: WatchlistEntry[]
  profiles: Profile[]
  profileName: (profileId: string) => string
  onOpenMovie?: (movie: WatchEntry['movie']) => void
  onMarkWatched: (entry: WatchlistEntry) => void
  onRemove: (entry: WatchlistEntry) => void
  isPending?: (tmdbId: number) => boolean
  /** Household history, for the prune card's "films you've watched". */
  history?: WatchEntry[]
  onRemoveWatched?: (entries: WatchlistEntry[]) => void
  onKeep?: (entry: WatchlistEntry) => void
  now?: () => Date
}

/**
 * Streaming services and genres for every listed film, looked up from TMDB
 * as the screen opens. http.ts memoizes per URL, so reopening the screen
 * (or a film already looked up elsewhere) costs nothing. A failed lookup
 * leaves that film's facts unknown, which the filters treat as "keep".
 */
function useFilmFacts(entries: WatchlistEntry[]): { facts: ReadonlyMap<number, FilmFacts>; settled: boolean } {
  const [facts, setFacts] = useState<Map<number, FilmFacts>>(new Map())
  // Lookups answered or failed, for this set of ids: two per film (services and genres).
  const [done, setDone] = useState<{ ids: string; count: number }>({ ids: '', count: 0 })
  const ids = entries.map((e) => e.movie.tmdbId).join(',')

  useEffect(() => {
    let cancelled = false
    setDone({ ids, count: 0 })
    const merge = (id: number, patch: FilmFacts) => {
      if (cancelled) return
      setFacts((prev) => new Map(prev).set(id, { ...prev.get(id), ...patch }))
    }
    const finish = () => { if (!cancelled) setDone((d) => ({ ids, count: d.ids === ids ? d.count + 1 : 1 })) }
    for (const e of entries) {
      const id = e.movie.tmdbId
      getWatchProviders(id).then((a) => merge(id, { streaming: a.streaming })).catch(() => {}).finally(finish)
      getMovieGenres(id).then((genres) => merge(id, { genres })).catch(() => {}).finally(finish)
    }
    return () => { cancelled = true }
    // Keyed on the ids, not the array identity, which changes every render.
  }, [ids])

  return { facts, settled: done.ids === ids && done.count >= entries.length * 2 }
}

/** Longest the Watchlist waits for its data before restoring scroll anyway, so a slow or failed lookup can't strand it. */
export const RESTORE_WAIT_MS = 2500

/** True once `ms` has passed since mount. */
function useWaited(ms: number): boolean {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), ms)
    return () => clearTimeout(t)
  }, [ms])
  return waited
}

/** The film's streaming services that the household has switched on; undefined while unknown. */
function onOurServices(facts: FilmFacts | undefined): ServiceKey[] | undefined {
  const enabled = getEnabledServices()
  return facts?.streaming?.filter((k) => enabled.includes(k))
}

/** The shared household backlog. Reachable from the top bar and "See all" under Up next. */
export function WatchlistScreen({
  entries, profiles, profileName, onOpenMovie, onMarkWatched, onRemove, isPending,
  history = [], onRemoveWatched, onKeep, now = () => new Date(),
}: Props) {
  const [view, setViewState] = useState<WatchlistView>(() => loadView())
  const setView = (next: WatchlistView) => { setViewState(next); saveView(next) }
  const [sheet, setSheet] = useState<'sort' | 'genre' | 'review' | null>(null)

  const { facts: tmdbFacts, settled: factsSettled } = useFilmFacts(entries)
  const plex = usePlexFilms(entries)
  // A film on Plex counts as on our services, like a subscription.
  const facts = useMemo(() => {
    if (plex.size === 0) return tmdbFacts
    const merged = new Map(tmdbFacts)
    for (const id of plex.keys()) merged.set(id, { ...merged.get(id), onPlex: true })
    return merged
  }, [tmdbFacts, plex])
  const ids = entries.map((e) => e.movie.tmdbId)
  const rtFor = useRtScoresFor(ids)
  const omdbFor = useOmdbScoresFor(ids)
  const shown = useMemo(
    () => applyView(entries, view, facts, getEnabledServices(), rtFor, omdbFor),
    [entries, view, facts, rtFor, omdbFor],
  )
  // Restore scroll only once the rows the saved view shows have settled: a services or genre filter
  // needs each film's TMDB facts, and a score sort or filter needs its scores. Plex only ever adds
  // a few films to the services filter and has no "answered" signal, so the time cap covers it.
  const needsFacts = view.onOurServices || view.genre !== null
  const needsScores = view.sort === 'critic' || view.sort === 'audience' || view.hasCriticScore
  const scoresSettled = ids.every((id) => hasRtAnswer(id) && omdbFor(id) !== undefined)
  const waited = useWaited(RESTORE_WAIT_MS)
  useScrollRestoration(WATCHLIST_ROUTE_KEY, waited || ((!needsFacts || factsSettled) && (!needsScores || scoresSettled)))
  const genres = genreCounts(entries, facts)
  // The prune card counts the whole shared list, whatever the filters show.
  const watched = watchedOnWatchlist(entries, history)
  const stale = staleOnWatchlist(entries, history, now())

  if (entries.length === 0) {
    return (
      <div className="screen">
        <h1>Watchlist</h1>
        <p className="empty">
          Nothing saved yet. Tap the bookmark on any film to add it to the household watchlist.
        </p>
      </div>
    )
  }

  return (
    <div className="screen">
      <h1>Watchlist</h1>
      <WatchlistControls
        view={view}
        profiles={profiles}
        shown={shown.length}
        total={entries.length}
        filtered={isFiltered(view)}
        onChange={setView}
        onOpenSort={() => setSheet('sort')}
        onOpenGenre={() => setSheet('genre')}
        onClearFilters={() => setView(clearFilters(view))}
      />

      {onRemoveWatched && onKeep && (
        <PruneCard
          watched={watched.length}
          stale={stale.length}
          onRemoveWatched={() => onRemoveWatched(watched)}
          onReview={() => setSheet('review')}
        />
      )}

      {shown.length === 0 && <p className="empty">No films match these filters.</p>}
      {shown.map((entry) => (
        <WatchlistRow
          key={entry.movie.tmdbId}
          entry={entry}
          addedByName={profileName(entry.profileId)}
          onOpenMovie={onOpenMovie}
          onMarkWatched={onMarkWatched}
          onRemove={onRemove}
          pending={isPending?.(entry.movie.tmdbId) ?? false}
          streaming={onOurServices(facts.get(entry.movie.tmdbId))}
          plex={plex.get(entry.movie.tmdbId)}
        />
      ))}

      {sheet === 'sort' && (
        <OptionSheet<WatchlistSort>
          title="Sort by"
          options={SORT_ORDER.map((value) => ({ value, label: SORT_LABELS[value] }))}
          selected={view.sort}
          onSelect={(sort) => setView({ ...view, sort })}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'review' && onKeep && (
        <ReviewSheet films={stale} onKeep={onKeep} onRemove={onRemove} onClose={() => setSheet(null)} isPending={isPending} />
      )}
      {sheet === 'genre' && (
        <OptionSheet<string>
          title="Genre"
          options={[
            { value: '', label: 'Any genre' },
            ...genres.map(({ genre, count }) => ({ value: genre, label: `${genre} · ${count}` })),
          ]}
          selected={view.genre ?? ''}
          onSelect={(g) => setView({ ...view, genre: g === '' ? null : g })}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  )
}
