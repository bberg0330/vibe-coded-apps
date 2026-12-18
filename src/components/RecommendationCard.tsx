import { posterUrl } from '../api/tmdb'
import { PlexBadge } from './PlexBadge'
import { WatchlistButton } from './WatchlistButton'
import type { Movie, PlexFilm } from '../types'

type Props = {
  movie: Movie
  onOpen?: (movie: Movie) => void
  /** Short visible caption saying why this is recommended, e.g. "with Bill Murray". */
  reason?: string | null
  /** Omit to hide the watchlist toggle. */
  onToggleWatchlist?: (movie: Movie) => void
  onWatchlist?: boolean
  watchlistPending?: boolean
  /** Set when the film is in a Plex library shared with the household: a "Plex ↗" row under the scores. */
  plex?: PlexFilm
}

/**
 * A rail card for the recommendations row.
 *
 * The row used to render `MovieCard` — a 351px-wide row component — squeezed
 * into a 220px box. Everything that makes that card readable depends on
 * horizontal room, so the title truncated to "Practical ..." for all but the
 * shortest names, which is the one thing a recommendation has to get across.
 *
 * This is the vertical form the layout actually wants: poster on top, title
 * given two full lines beneath it, then an optional "why" caption that wraps
 * to two lines. There is no ✓: the whole card is one tap target into the
 * film's details, where watched is marked — this nudges people to look at a
 * recommendation before dismissing it, and gives the caption room. The one
 * action is the small watchlist toggle pinned to the poster's corner, for
 * saving a film for later without opening it.
 */
export function RecommendationCard({
  movie, onOpen, reason = null, onToggleWatchlist, onWatchlist = false, watchlistPending = false, plex,
}: Props) {
  const poster = posterUrl(movie.posterPath, 'w342')

  return (
    <div className="rec-card">
      {/*
        * The open button is the title, stretched over the card by
        * .card-open::after, so the Plex link can sit inside the card (a link
        * can't go inside a button).
        */}
      <div className="rec-card-main">
        {poster
          ? <img className="rec-poster" src={poster} alt="" loading="lazy" />
          : <div className="rec-poster poster-empty" aria-hidden="true" />}
        <button className="card-open" onClick={() => onOpen?.(movie)}>
          <span className="rec-title">{movie.title}</span>
        </button>
        <div className="rec-meta">
          {/* No year here: two scores plus a year don't fit 120px. Each score hides when missing. */}
          {typeof movie.tomatometer === 'number' && (
            <span className="score" title="Critic score"><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></span>
          )}
          {typeof movie.popcornmeter === 'number' && (
            <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
          )}
        </div>
        {plex && <div className="badges rec-plex"><PlexBadge title={movie.title} plex={plex} /></div>}
        {reason && <div className="rec-reason" title={reason}>{reason}</div>}
      </div>
      {onToggleWatchlist && (
        <WatchlistButton
          compact
          title={movie.title}
          saved={onWatchlist}
          disabled={watchlistPending}
          onClick={(e) => {
            e.stopPropagation()
            onToggleWatchlist(movie)
          }}
        />
      )}
    </div>
  )
}
