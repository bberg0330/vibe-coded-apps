import { useEffect } from 'react'
import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { savedMonth } from '../data/watchlistPrune'
import type { WatchlistEntry } from '../types'

const TITLE = 'Saved over 6 months ago'

/**
 * Review sheet for old Watchlist films, oldest first. Keep moves a film's
 * saved date to today (it leaves this list); Remove takes it off the
 * Watchlist with the usual Undo toast. Closes itself once nothing is left.
 * Figma: 03 Screens · 19 (frame 5). .sheet.review-sheet
 */
export function ReviewSheet({ films, onKeep, onRemove, onClose, isPending }: {
  films: WatchlistEntry[]
  onKeep: (entry: WatchlistEntry) => void
  onRemove: (entry: WatchlistEntry) => void
  onClose: () => void
  isPending?: (tmdbId: number) => boolean
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  useEffect(() => { if (films.length === 0) onClose() }, [films.length])

  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet review-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{TITLE}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Done</button>
        </div>
        <ul className="review-list">
          {films.map((e) => {
            const pending = isPending?.(e.movie.tmdbId) ?? false
            const poster = e.movie.posterPath ? posterUrl(e.movie.posterPath) : null
            return (
              <li key={e.movie.tmdbId} className="review-row">
                {poster
                  ? <img className="review-poster" src={poster} alt="" />
                  : <div className="review-poster poster-empty" aria-hidden="true" />}
                <div className="review-text">
                  <p className="review-title">{e.movie.title}</p>
                  <p className="review-meta">{savedMonth(e.addedAt)}</p>
                </div>
                <Button variant="secondary" disabled={pending} onClick={() => onKeep(e)}>Keep</Button>
                <Button variant="secondary" disabled={pending} onClick={() => onRemove(e)}>Remove</Button>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
