import { posterUrl } from '../api/tmdb'
import { Poster } from './Poster'
import type { WatchEntry, Availability } from '../types'

type Props = {
  movie: WatchEntry['movie'] & { availability: Availability }
  onOpen?: (movie: WatchEntry['movie'] & { availability: Availability }) => void
}

/**
 * Summary of the profile's most recently watched film — no watch/watching
 * actions, since logging is what produced this entry in the first place, but
 * tapping the card opens the movie's Cast screen like MovieCard does. Unlike
 * MovieCard it shows no service badge: you've already watched it, and the
 * Cast screen shows where to watch if you tap through.
 */
export function LastWatchedCard({ movie, onOpen }: Props) {
  const poster = posterUrl(movie.posterPath)
  return (
    <div className="card last-watched-card">
      <button className="card-main" onClick={() => onOpen?.(movie)}>
        <Poster src={poster} />
        <div className="card-body">
          <div className="card-title">{movie.title}</div>
          <div className="card-meta">
            {movie.year !== null && <span>{movie.year}</span>}
            {movie.tomatometer !== null && (
              <span className="score" title="Critic score"><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></span>
            )}
            {typeof movie.popcornmeter === 'number' && (
              <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
            )}
          </div>
        </div>
      </button>
    </div>
  )
}
