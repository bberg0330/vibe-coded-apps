import { posterUrl } from '../api/tmdb'
import { IconButton } from './IconButton'
import { Poster } from './Poster'
import { Pill } from './Pill'
import { RtScores } from './RtScores'
import { WatchlistButton } from './WatchlistButton'
import type { ScoresFilm } from './ScoresSheet'

/**
 * A film in a Rewind year: rank, poster, title, Rotten Tomatoes scores
 * (RtScores, like every other card), where it's watchable (Stream/Rent pill),
 * and two 44px actions: add to watchlist and mark as watched. Watched films
 * stay in the list, dimmed, with a green ✓. Same card shell as WatchlistRow.
 * The title is the open button, stretched over the row (.card-open::after),
 * so the scores can be a button of their own. .card.rewind-row
 */
export function RewindRow({
  rank, film, posterPath, where, watched, onWatchlist, pending = false,
  onOpen, onToggleWatchlist, onToggleWatched, canUnmark = true,
}: {
  rank: number
  film: ScoresFilm
  posterPath: string | null
  /** "Stream · Netflix" / "Rent · Apple TV", or null when not watchable at home. */
  where: string | null
  watched: boolean
  onWatchlist: boolean
  pending?: boolean
  onOpen: () => void
  onToggleWatchlist: () => void
  onToggleWatched: () => void
  /** False when the film was logged as a dated movie night: Rewind only undoes its own "seen before" marks. */
  canUnmark?: boolean
}) {
  const { title } = film
  return (
    <div className={watched ? 'card rewind-row watched' : 'card rewind-row'}>
      <span className="rewind-rank" aria-label={`Number ${rank}`}>{rank}</span>
      <div className="card-main card-main-stretch">
        <Poster src={posterUrl(posterPath)} />
        <div className="card-body">
          <button className="card-open" onClick={onOpen}>
            <span className="card-title">{title}</span>
          </button>
          <div className="card-meta">
            <RtScores movie={film} />
          </div>
          {where && <Pill>{where}</Pill>}
        </div>
      </div>
      <div className="card-actions">
        <WatchlistButton title={title} saved={onWatchlist} disabled={pending} onClick={(e) => { e.stopPropagation(); onToggleWatchlist() }} />
        <IconButton
          icon="✓"
          watched={watched}
          ariaLabel={watched ? `${title} watched${canUnmark ? '. Unmark' : ''}` : `Mark ${title} as watched`}
          ariaPressed={watched}
          disabled={pending || (watched && !canUnmark)}
          onClick={(e) => { e.stopPropagation(); onToggleWatched() }}
        />
      </div>
    </div>
  )
}
