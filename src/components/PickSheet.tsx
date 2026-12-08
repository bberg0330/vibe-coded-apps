import { useState } from 'react'
import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { RUNTIME_FILTERS, fitsRuntime, formatRuntime, nextPick, type RuntimeFilter } from '../data/pickForUs'
import type { WatchlistEntry } from '../types'

const TITLE = 'Pick for us'

/**
 * Pick for us: one Watchlist film at random, from `films` (the pool App chose:
 * whoever's turn it is, or the whole list). Length chips filter the draw and
 * reset to Any each time the sheet opens; Pick again goes through every film
 * before repeating. ✓ Watch tonight hands the film back to App to log.
 * Figma: 03 Screens · 19 (frames 2 and 3). .sheet.pick-sheet
 */
export function PickSheet({ films, sourceLabel, savedBy, onWatch, onClose, random = Math.random }: {
  films: WatchlistEntry[]
  /** "Brian’s Watchlist" or "the Watchlist". */
  sourceLabel: string
  savedBy: (profileId: string) => string
  onWatch: (entry: WatchlistEntry) => void
  onClose: () => void
  random?: () => number
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  const [filter, setFilter] = useState<RuntimeFilter>('any')
  const [first] = useState(() => nextPick(films, [], random))
  const [shown, setShown] = useState<number[]>(first ? [first.movie.tmdbId] : [])
  const [current, setCurrent] = useState<WatchlistEntry | null>(first)

  const fitting = fitsRuntime(films, filter)
  // Keep the current film if it still fits; otherwise draw from what does.
  const film = current && fitting.some((e) => e.movie.tmdbId === current.movie.tmdbId) ? current : null

  const draw = (pool: WatchlistEntry[], already: number[]) => {
    const next = nextPick(pool, already.filter((id) => pool.some((e) => e.movie.tmdbId === id)), random)
    // Every film shown once: start a new cycle from this one.
    const cycled = next !== null && already.includes(next.movie.tmdbId)
    setShown(next === null ? already : cycled ? [next.movie.tmdbId] : [...already, next.movie.tmdbId])
    setCurrent(next)
  }

  const chooseFilter = (f: RuntimeFilter) => {
    setFilter(f)
    const pool = fitsRuntime(films, f)
    if (!(current && pool.some((e) => e.movie.tmdbId === current.movie.tmdbId))) draw(pool, shown)
  }

  const label = RUNTIME_FILTERS.find((f) => f.id === filter)!.label
  const count = films.length === 1 ? '1 film' : `${films.length} films`

  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet pick-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{TITLE}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Close</button>
        </div>
        <p className="pick-source">From {sourceLabel} · {count}</p>
        <div className="pick-runtime" role="group" aria-label="Length">
          {RUNTIME_FILTERS.map((f) => (
            <button
              key={f.id} type="button" className="chip" aria-pressed={filter === f.id}
              onClick={() => chooseFilter(f.id)}
            >{f.label}</button>
          ))}
        </div>
        {film ? (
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
              </div>
            </div>
            <div className="pick-actions">
              <Button onClick={() => onWatch(film)}>✓ Watch tonight</Button>
              <Button variant="secondary" onClick={() => draw(fitting, shown)} disabled={fitting.length < 2}>
                <span aria-hidden="true">🎲 </span>Pick again
              </Button>
            </div>
          </>
        ) : (
          <div className="pick-empty">
            <p>Nothing {label.toLowerCase()} on {sourceLabel}.</p>
            <Button onClick={() => chooseFilter('any')}>Show any length</Button>
          </div>
        )}
      </div>
    </>
  )
}
