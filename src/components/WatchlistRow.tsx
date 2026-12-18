import { useCurrentScores } from '../hooks/useCurrentScores'
import { posterUrl } from '../api/tmdb'
import { relativeAdded } from '../data/watchlist'
import { IconButton } from './IconButton'
import { Poster } from './Poster'
import { Badge } from './Badge'
import { SERVICES } from '../data/providers'
import type { PlexFilm, ServiceKey, WatchEntry, WatchlistEntry } from '../types'

/** Rows show this many service badges, then "+N" (Figma 03 Screens · 21). */
const MAX_BADGES = 2

/**
 * One film on the shared watchlist: poster, title, year + scores, where it
 * streams, and who added it. ✓ logs a watch (which also takes it off the
 * list); × removes it from the list without logging anything. A film in a
 * shared Plex library gets a "Plex ↗" link badge first. Same card shell as
 * HistoryRow, except the open button is the title stretched over the row, so
 * the Plex link can sit inside it.
 */
export function WatchlistRow({
  entry, addedByName, onOpenMovie, onMarkWatched, onRemove, pending = false, now, streaming, plex,
}: {
  /** Set when the film is in a Plex library shared with the household. */
  plex?: PlexFilm
  /**
   * The household's switched-on services this film streams on. Undefined while
   * unknown (lookup loading or failed): no line. Empty: "Not on your services".
   */
  streaming?: ServiceKey[]
  entry: WatchlistEntry
  /** Display name of the profile that added it. */
  addedByName: string
  onOpenMovie?: (movie: WatchEntry['movie']) => void
  onMarkWatched: (entry: WatchlistEntry) => void
  onRemove: (entry: WatchlistEntry) => void
  /** True while a save for this film is in flight; disables both buttons. */
  pending?: boolean
  /** Injectable clock for the relative date, for tests. */
  now?: number
}) {
  const stored = entry.movie
  const movie = useCurrentScores(stored)

  return (
    <div className="card">
      <div className="card-main card-main-stretch">
        <Poster src={posterUrl(movie.posterPath)} />
        <div className="card-body">
          <button
            className="card-open"
            onClick={() => onOpenMovie?.(movie)}
            style={{ cursor: onOpenMovie ? 'pointer' : 'default' }}
          >
            <span className="card-title" data-testid="watchlist-title">{movie.title}</span>
          </button>
          <div className="card-meta">
            {movie.year !== null && <span>{movie.year}</span>}
            {typeof movie.tomatometer === 'number' && (
              <span className="score" title="Critic score"><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></span>
            )}
            {typeof movie.popcornmeter === 'number' && (
              <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
            )}
          </div>
          {(streaming || plex) && (
            <div className="badges">
              {plex && (
                <a className="badge badge-link" href={plex.url} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${movie.title} on Plex`}>
                  Plex <span aria-hidden="true">↗</span>
                </a>
              )}
              {plex?.stale && <span className="badges-empty">may be unavailable</span>}
              {!plex && streaming?.length === 0 && <span className="badges-empty">Not on your services</span>}
              {streaming && streaming.length > 0 && (() => {
                const room = MAX_BADGES - (plex ? 1 : 0)
                return <>
                  {streaming.slice(0, room).map((k) => <Badge label={SERVICES[k].label} key={k} />)}
                  {streaming.length > room && <Badge label={`+${streaming.length - room}`} />}
                </>
              })()}
            </div>
          )}
          <div className="card-meta added-by">
            Added by {addedByName} · {relativeAdded(entry.addedAt, now)}
          </div>
        </div>
      </div>

      <div className="card-actions">
        <IconButton
          icon="✓"
          primary
          ariaLabel={`Mark ${movie.title} as watched`}
          disabled={pending}
          onClick={(e) => {
            e.stopPropagation()
            onMarkWatched(entry)
          }}
        />
        <IconButton
          icon="×"
          ariaLabel={`Remove ${movie.title} from watchlist`}
          disabled={pending}
          onClick={(e) => {
            e.stopPropagation()
            onRemove(entry)
          }}
        />
      </div>
    </div>
  )
}
