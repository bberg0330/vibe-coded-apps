import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { watchedAgo, type WatchAgainFilm } from '../data/watchAgain'

const TITLE = 'Watch again'

type Props = {
  /** Up to five films to show, already limited to what's streamable; null while the where-to-watch lookups are still answering. */
  films: WatchAgainFilm[] | null
  /** Opens the film's own screen, where it can be logged again. */
  onOpen: (movie: WatchAgainFilm['movie']) => void
  onClose: () => void
}

/**
 * Watch again: films the household loved at least a year ago, ❤️ from everyone first, then the
 * longest ago. Tapping a row opens the film. Nothing streamable shows "Nothing to watch again".
 * Figma: Movie Night UX/UI Baseline · 03 Screens · 32. .sheet.pick-sheet
 */
export function WatchAgainSheet({ films, onOpen, onClose }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  let body
  if (films === null) {
    body = <div className="pick-empty" aria-live="polite"><p>Checking what’s streaming…</p></div>
  } else if (films.length === 0) {
    body = (
      <div className="swipe-handoff">
        <h3 className="pick-title">Nothing to watch again</h3>
        <p className="pick-meta">No film you both loved is on your services right now.</p>
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
    )
  } else {
    body = (
      <>
        <p className="pick-source">You both loved these. Pick one to open.</p>
        <ul className="match-list">
          {films.map((f) => (
            <li key={f.movie.tmdbId}>
              <button type="button" className="match-row again-row" onClick={() => onOpen(f.movie)}>
                {f.movie.posterPath
                  ? <img className="match-poster" src={posterUrl(f.movie.posterPath) ?? undefined} alt="" />
                  : <div className="match-poster poster-empty" aria-hidden="true" />}
                <span className="match-text">
                  <span className="match-title">{f.movie.title}</span>
                  <span className="pick-meta">{[f.movie.year, watchedAgo(f.lastWatchedAt)].filter(Boolean).join(' · ')}</span>
                </span>
                <span aria-hidden="true">{f.allLoved ? '❤️' : '👍'}</span>
                <span className="sr-only">{f.allLoved ? 'Everyone loved it' : 'Everyone liked it'}</span>
              </button>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet pick-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{TITLE}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Close</button>
        </div>
        {body}
      </div>
    </>
  )
}
