import { useEffect, useState } from 'react'
import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { Chip } from './Chip'
import { PlexBadge } from './PlexBadge'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { RUNTIME_FILTERS, fitsRuntime, formatRuntime, includesFilm, nextPick, type RuntimeFilter } from '../data/pickForUs'
import type { PlexFilm, WatchlistEntry } from '../types'

const TITLE = 'Pick for us'

/**
 * Pick for us: one Watchlist film at random, from `films` (the pool App chose:
 * whoever's turn it is, or the whole list). Length chips filter the draw and
 * open on tonight's earlier choice (pickMood.ts), else Any; Pick again goes through every film
 * before repeating. ✓ Watch tonight hands the film back to App to log.
 * Figma: 03 Screens · 19 (frames 2 and 3). .sheet.pick-sheet
 */
export function PickSheet({ films, sourceLabel, savedBy, onWatch, onClose, random = Math.random, checking = false, watchlistEmpty = false, plex, weightOf, initialFilter = 'any', onFilterChange }: {
  /** Films in a Plex library shared with the household: the pick gets a "Plex ↗" link. */
  plex?: ReadonlyMap<number, PlexFilm>
  /** The films in the draw: on the household's services already. */
  films: WatchlistEntry[]
  /** True while the where-to-watch lookups are still answering. */
  checking?: boolean
  /** True when the Watchlist itself is empty: the sheet closes. */
  watchlistEmpty?: boolean
  /** "Brian’s Watchlist" or "the Watchlist". */
  sourceLabel: string
  savedBy: (profileId: string) => string
  onWatch: (entry: WatchlistEntry) => void
  onClose: () => void
  random?: () => number
  /** Taste weights for the draw (data/tasteWeights.ts); omitted: every film equally likely. */
  weightOf?: (entry: WatchlistEntry) => number
  /** The length chip to open on (tonight's choice, remembered by App); default Any. */
  initialFilter?: RuntimeFilter
  /** Called when a length chip is chosen, so App can remember it. */
  onFilterChange?: (filter: RuntimeFilter) => void
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  const [filter, setFilterState] = useState<RuntimeFilter>(initialFilter)
  const setFilter = (next: RuntimeFilter) => { setFilterState(next); onFilterChange?.(next) }
  const [first] = useState(() => nextPick(fitsRuntime(films, initialFilter), [], random, weightOf))
  const [shown, setShown] = useState<number[]>(first ? [first.movie.tmdbId] : [])
  const [current, setCurrent] = useState<WatchlistEntry | null>(first)

  const fitting = fitsRuntime(films, filter)
  const film = includesFilm(fitting, current) ? current : null

  const draw = (pool: WatchlistEntry[]) => {
    const next = nextPick(pool, shown, random, weightOf)
    if (next === null) { setCurrent(null); return }
    // Every film in this pool shown once: forget them and start a new cycle with this one.
    const inPool = new Set(pool.map((e) => e.movie.tmdbId))
    const cycled = shown.includes(next.movie.tmdbId)
    setShown(cycled ? [...shown.filter((id) => !inPool.has(id)), next.movie.tmdbId] : [...shown, next.movie.tmdbId])
    setCurrent(next)
  }

  // The film on show stopped fitting (a runtime arrived, or it was ticked or
  // removed elsewhere): draw another. An empty Watchlist closes the sheet.
  const fittingKey = fitting.map((e) => e.movie.tmdbId).join(',')
  useEffect(() => {
    if (watchlistEmpty) onClose()
    else if (!film && fitting.length > 0) draw(fitting)
  }, [fittingKey, watchlistEmpty])

  const filmPlex = film ? plex?.get(film.movie.tmdbId) : undefined
  const count = films.length === 1 ? '1 film' : `${films.length} films`

  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet pick-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{TITLE}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Close</button>
        </div>
        <p className="pick-source">From {sourceLabel}{checking || films.length === 0 ? '' : ` · ${count}`}</p>
        <div className="pick-runtime" role="group" aria-label="Length">
          {RUNTIME_FILTERS.map((f) => (
            <Chip key={f.id} label={f.label} active={filter === f.id} onClick={() => setFilter(f.id)} />
          ))}
        </div>
        {checking ? (
          <div className="pick-empty" aria-live="polite"><p>Checking what’s streaming…</p></div>
        ) : films.length === 0 ? (
          <div className="pick-empty" aria-live="polite"><p>Nothing from {sourceLabel} is playing on your services right now.</p></div>
        ) : film ? (
          <>
            <div className="pick-film" aria-live="polite">
              {film.movie.posterPath
                ? <img className="pick-poster" src={posterUrl(film.movie.posterPath, 'w342') ?? undefined} alt="" />
                : <div className="pick-poster poster-empty" aria-hidden="true" />}
              <div className="pick-film-text">
                <h3 className="pick-title">{film.movie.title}</h3>
                <p className="pick-meta">
                  {[film.movie.year, film.runtimeMin ? formatRuntime(film.runtimeMin) : null].filter(Boolean).join(' · ')}
                </p>
                <p className="pick-meta">Saved by {savedBy(film.profileId)}</p>
                {filmPlex && <div className="badges pick-plex"><PlexBadge title={film.movie.title} plex={filmPlex} /></div>}
              </div>
            </div>
            <div className="pick-actions">
              <Button onClick={() => onWatch(film)}>✓ Watch tonight</Button>
              <Button variant="secondary" onClick={() => draw(fitting)} disabled={fitting.length < 2}>
                <span aria-hidden="true">🎲 </span>Pick again
              </Button>
            </div>
          </>
        ) : (
          <div className="pick-empty">
            <p>Nothing on your services is short enough. Try a longer runtime.</p>
            <Button onClick={() => setFilter('any')}>Show any length</Button>
          </div>
        )}
      </div>
    </>
  )
}
