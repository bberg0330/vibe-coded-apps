import { useEffect, useMemo, useState } from 'react'
import { getRewindYear, type RewindFilm } from '../api/rewind'
import { getWatchProviders } from '../api/tmdb'
import { getCachedScores, type RtScoreData } from '../data/scores'
import { useRtScoresFor } from '../hooks/useFilmScores'
import { useScrollRestoration } from '../hooks/useScrollRestoration'
import { movieBlend } from '../data/scoreBlend'
import { getEnabledServices } from '../data/providers'
import { whereToWatch } from '../data/providerIds'
import { getSeenBefore, watchCount } from '../data/history'
import { rewindProgress } from '../data/rewindProgress'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { ErrorRetry } from '../components/ErrorRetry'
import { OptionSheet } from '../components/OptionSheet'
import { RewindRow } from '../components/RewindRow'
import { SkeletonRows } from '../components/SkeletonRows'
import { Progress } from '../components/YearTile'
import type { Availability } from '../types'

type Sort = 'rating' | 'critic' | 'popularity'
const SORTS: { value: Sort; label: string }[] = [
  { value: 'rating', label: 'Rating' },
  { value: 'critic', label: 'Critic score' },
  { value: 'popularity', label: 'Popularity' },
]

/** A film's critics blend (Tomatometer and Metacritic) from the score caches; null with neither. */
function criticsOf(tmdbId: number, rtFor: (tmdbId: number) => RtScoreData | null): number | null {
  const omdb = getCachedScores(tmdbId)
  // A Movie's tomatometer/popcornmeter fields hold Metacritic and IMDb, as the cache's critic/audience do.
  return movieBlend({ tomatometer: omdb?.critic ?? null, popcornmeter: omdb?.audience ?? null }, rtFor(tmdbId)).critics
}

/**
 * One Rewind year: the top films in rank order, household progress, sort,
 * and "Watchable now". The filter is off when a year opens, so the whole list
 * shows, and isn't remembered; on, it keeps your services and rentals. Progress
 * always counts the whole list, whatever the filter shows. A year that
 * isn't ready shows an "unlocks soon" message instead.
 */
export function RewindYearScreen({
  year, onBackToRewind, onOpenFilm, isOnWatchlist, onToggleWatchlist, onToggleWatched, isPending, version,
}: {
  year: number
  onBackToRewind: () => void
  onOpenFilm: (film: RewindFilm) => void
  isOnWatchlist: (tmdbId: number) => boolean
  onToggleWatchlist: (film: RewindFilm, availability: Availability | undefined) => void
  onToggleWatched: (film: RewindFilm, availability: Availability | undefined) => void
  isPending: (tmdbId: number) => boolean
  /** Bumped by the parent after a history or watchlist write, to re-read them. */
  version?: number
}) {
  const [films, setFilms] = useState<RewindFilm[] | null | 'locked'>(null)
  const [formerIds, setFormerIds] = useState<number[]>([])
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [where, setWhere] = useState<Map<number, Availability>>(new Map())
  const [watchableOnly, setWatchableOnly] = useState(false)
  const [sort, setSort] = useState<Sort>('rating')
  const [sortOpen, setSortOpen] = useState(false)

  // Back from a film lands where you left the list, once its rows have rendered.
  useScrollRestoration(`rewind-year:${year}`, films !== null || error)

  useEffect(() => {
    let live = true
    setError(false); setFilms(null)
    getRewindYear(year).then((y) => {
      if (!live) return
      setFilms(y ? y.films : 'locked')
      setFormerIds(y ? y.formerIds : [])
    }, () => { if (live) setError(true) })
    return () => { live = false }
  }, [year, attempt])

  // Where each film is watchable, a few at a time (the http cache keeps repeats free).
  useEffect(() => {
    if (!Array.isArray(films)) return
    let live = true
    const queue = films.map((f) => f.tmdbId)
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined && live; id = queue.shift()) {
        const a = await getWatchProviders(id).catch(() => ({ streaming: [], rent: [] }) as Availability)
        if (live) setWhere((m) => new Map(m).set(id, a))
      }
    }
    void Promise.all(Array.from({ length: 6 }, worker))
    return () => { live = false }
  }, [films])

  // Re-sorts by critic score as each film's Rotten Tomatoes answer lands. Above the early returns: it's a hook.
  const rtFor = useRtScoresFor(Array.isArray(films) ? films.map((f) => f.tmdbId) : [])
  const seenBefore = useMemo(() => new Set(getSeenBefore().map((e) => e.movie.tmdbId)), [version, films])

  if (error) return <div className="screen"><ErrorRetry message={`Couldn't load Rewind ${year}.`} onRetry={() => setAttempt((a) => a + 1)} /></div>
  if (films === 'locked') {
    return (
      <div className="screen rewind-locked">
        <span className="rewind-lock" aria-hidden="true">🔒</span>
        <h1>Rewind {year} unlocks soon</h1>
        <p className="empty">Scores for {year} are still arriving.</p>
        <Button onClick={onBackToRewind}>Back to Rewind</Button>
      </div>
    )
  }

  const enabled = getEnabledServices()
  const list = films ?? []
  const watchedCount = rewindProgress(list.map((f) => f.tmdbId), formerIds)
  const loadingWhere = list.some((f) => !where.has(f.tmdbId))
  const ranked = list.map((f, i) => ({ film: f, rank: i + 1 }))
  const sorted = sort === 'rating' ? ranked : [...ranked].sort((a, b) =>
    sort === 'popularity'
      ? b.film.popularity - a.film.popularity
      : (criticsOf(b.film.tmdbId, rtFor) ?? -1) - (criticsOf(a.film.tmdbId, rtFor) ?? -1))
  const shown = watchableOnly ? sorted.filter(({ film }) => whereToWatch(where.get(film.tmdbId), enabled) !== null) : sorted

  return (
    <div className="screen">
      <h1 className="rewind-title">Rewind {year}</h1>
      {films && (
        <div className="rewind-progress">
          <Progress watched={watchedCount} total={list.length} />
          <span className="empty">{watchedCount} of {list.length} watched</span>
        </div>
      )}
      <div className="rewind-controls">
        <Chip label={`Sort: ${SORTS.find((s) => s.value === sort)!.label} ▾`} active={false} onClick={() => setSortOpen(true)} />
        <Chip label={watchableOnly ? '✓ Watchable now' : 'Watchable now'} active={watchableOnly} onClick={() => setWatchableOnly((w) => !w)} />
      </div>
      {films === null && <SkeletonRows label={`Loading Rewind ${year}`} />}
      {films !== null && list.length === 0 && <p className="empty">No films from {year} have enough votes to rank.</p>}
      {films && watchableOnly && loadingWhere && shown.length === 0 && <SkeletonRows label="Checking where to watch" />}
      {films && list.length > 0 && !loadingWhere && shown.length === 0 && (
        <p className="empty">None of these are on your services or for rent right now. Turn off Watchable now to see them all.</p>
      )}
      {shown.map(({ film, rank }) => {
        const watched = watchCount(film.tmdbId) > 0
        return (
          <RewindRow
            key={film.tmdbId}
            rank={rank}
            film={{ tmdbId: film.tmdbId, title: film.title, year }}
            posterPath={film.posterPath}
            where={whereToWatch(where.get(film.tmdbId), enabled)}
            watched={watched}
            canUnmark={!watched || seenBefore.has(film.tmdbId)}
            onWatchlist={isOnWatchlist(film.tmdbId)}
            pending={isPending(film.tmdbId)}
            onOpen={() => onOpenFilm(film)}
            onToggleWatchlist={() => onToggleWatchlist(film, where.get(film.tmdbId))}
            onToggleWatched={() => onToggleWatched(film, where.get(film.tmdbId))}
          />
        )
      })}
      {sortOpen && (
        <OptionSheet title="Sort" options={SORTS} selected={sort} onSelect={setSort} onClose={() => setSortOpen(false)} />
      )}
    </div>
  )
}
