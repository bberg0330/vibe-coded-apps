import { posterUrl } from '../api/tmdb'
import { SERVICES, RENT_SERVICES } from '../data/providers'
import { Badge } from './Badge'
import { IconButton } from './IconButton'
import { Pill } from './Pill'
import { PlexBadge } from './PlexBadge'
import { Poster } from './Poster'
import { WatchlistButton } from './WatchlistButton'
import type { Movie, PlexFilm } from '../types'

type Props = {
  movie: Movie
  /** Omit together with `noOpen` when there is nowhere for the card to navigate to. */
  onOpen?: (movie: Movie) => void
  onToggleWatched: (movie: Movie) => void
  /** Whether this film has been logged at all. How many times lives only on the History screen. */
  watched: boolean
  /**
   * When true, the main area renders as a plain div rather than a button:
   * for a header card with nowhere to navigate to (e.g. the searched movie
   * on its own Cast screen), a full-width tap target that does nothing
   * reads as broken.
   */
  noOpen?: boolean
  /** True once a where-to-watch lookup has answered; with no services found, the card says so. */
  availabilityChecked?: boolean
  /** True while a save for this film is in flight. Disables the button so a second tap can't race the first. */
  pending?: boolean
  /**
   * Short nowrap pill shown next to the badges (e.g. "Watching tonight") —
   * null/undefined renders nothing. The caller decides the text and when it
   * applies; MovieCard only renders it.
   */
  watchingLabel?: string | null
  /** Optional tooltip explaining why this is recommended (e.g. actor name) */
  recommendationTooltip?: string | null
  /** Omit to hide the watchlist toggle entirely. */
  onToggleWatchlist?: (movie: Movie) => void
  /** Whether this film is on the household watchlist. */
  onWatchlist?: boolean
  /** True while a watchlist save for this film is in flight. */
  watchlistPending?: boolean
  /** Set when the film is in a Plex library shared with the household: a "Plex ↗" link leads the badges. */
  plex?: PlexFilm
}

export function MovieCard({
  movie, onOpen, onToggleWatched, watched, noOpen, pending = false,
  watchingLabel = null, recommendationTooltip = null,
  onToggleWatchlist, onWatchlist = false, watchlistPending = false, availabilityChecked = false, plex,
}: Props) {
  const poster = posterUrl(movie.posterPath)
  const badges = [
    ...movie.availability.streaming.map((k) => SERVICES[k].label),
    ...movie.availability.rent.map((k) => RENT_SERVICES[k].label),
  ]

  const titleText = <span className={noOpen ? 'card-title card-title-full' : 'card-title'} title={recommendationTooltip ?? undefined}>{movie.title}</span>
  const body = (
    <>
      <Poster src={poster} />
      <div className="card-body">
        {/*
          * The open button is the title, stretched over the card by
          * .card-open::after, so the Plex link can sit inside the card
          * (a link can't go inside a button). Same as WatchlistRow.
          */}
        {noOpen
          ? titleText
          : <button className="card-open" onClick={() => onOpen?.(movie)}>{titleText}</button>}
        <div className="card-meta">
          {movie.year !== null && <span>{movie.year}</span>}
          <span className={movie.tomatometer === null ? 'score-none' : 'score'} title="Critic score">
            {movie.tomatometer === null
              ? 'No critic score'
              : <><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></>}
          </span>
          {/*
            * ⭐, not 🍿. This value is IMDb's user rating scaled to a
            * percentage (see parseImdbRating) — not Rotten Tomatoes'
            * Popcornmeter, which has no public API. The popcorn icon claimed
            * a source the number doesn't come from. The `popcornmeter` field
            * name is left alone deliberately: renaming it would mean
            * migrating every stored history and watching entry.
            */}
          {typeof movie.popcornmeter === 'number' && (
            <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
          )}
          {watchingLabel && <Pill>{watchingLabel}</Pill>}
        </div>
        <div className="badges">
          {plex && <PlexBadge title={movie.title} plex={plex} />}
          {badges.map((label) => <Badge label={label} key={label} />)}
          {availabilityChecked && !plex && badges.length === 0 && <span className="badges-empty">No streaming or rental found</span>}
        </div>
      </div>
    </>
  )

  return (
    <div className="card">
      <div className={noOpen ? 'card-main' : 'card-main card-main-stretch'}>{body}</div>

      <div className="card-actions">
        <IconButton
          icon="✓"
          watched={watched}
          ariaLabel={watched ? `Undo watched for ${movie.title}` : `Mark ${movie.title} as watched`}
          ariaPressed={watched}
          disabled={pending}
          onClick={(e) => {
            e.stopPropagation()
            onToggleWatched(movie)
          }}
        />
        {onToggleWatchlist && (
          <WatchlistButton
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
    </div>
  )
}
