import { posterUrl } from '../api/tmdb'
import { Poster } from './Poster'
import { RtScores } from './RtScores'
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
      {/* The title is the open button, stretched over the card, so the scores can be a button of their own. */}
      <div className="card-main card-main-stretch">
        <Poster src={poster} />
        <div className="card-body">
          <button className="card-open" onClick={() => onOpen?.(movie)}>
            <span className="card-title">{movie.title}</span>
          </button>
          <div className="card-meta">
            {movie.year !== null && <span>{movie.year}</span>}
            <RtScores movie={movie} />
          </div>
        </div>
      </div>
    </div>
  )
}
