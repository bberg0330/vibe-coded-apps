import { useEffect, useState } from 'react'
import { getRottenTomatoesScores } from '../api/omdb'
import { posterUrl } from '../api/tmdb'
import { relativeAdded } from '../data/watchlist'
import { IconButton } from './IconButton'
import { Poster } from './Poster'
import { Badge } from './Badge'
import { SERVICES } from '../data/providers'
import type { ServiceKey } from '../types'
import type { WatchEntry, WatchlistEntry } from '../types'

/** Rows show this many service badges, then "+N" (Figma 03 Screens · 21). */
const MAX_BADGES = 2

/**
 * One film on the shared watchlist: poster, title, year + scores, and who
 * added it. ✓ logs a watch (which also takes it off the list); × removes it
 * from the list without logging anything. Same card shell as HistoryRow.
 */
export function WatchlistRow({
  entry, addedByName, onOpenMovie, onMarkWatched, onRemove, pending = false, now, streaming,
}: {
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
  // The entry keeps the scores known when it was added. That snapshot can be
  // missing (film added before its scores were fetched) or stale (added when the
  // critic score was still Rotten Tomatoes, now Metacritic). So always look the
  // scores up, so the row matches the film's own screen. A cache hit costs no
  // request; the stored snapshot shows until the lookup answers and stays if it never does.
  // Kept with the film it belongs to, so a row reused for another film never shows the last one's scores.
  const [lookup, setLookup] = useState<{ tmdbId: number; critic?: number | null; audience?: number | null } | null>(null)
  useEffect(() => {
    let cancelled = false
    getRottenTomatoesScores(stored.tmdbId)
      .then((s) => { if (!cancelled) setLookup({ tmdbId: stored.tmdbId, ...s }) })
      .catch(() => undefined) // No answer: the row keeps whatever it stored.
    return () => { cancelled = true }
  }, [stored.tmdbId])
  const fetched = lookup?.tmdbId === stored.tmdbId ? lookup : null
  const movie = {
    ...stored,
    // A looked-up null means "no critic score": it beats the stored snapshot, which may be
    // an old Rotten Tomatoes number. Only an absent answer (lookup failed) keeps the stored one.
    tomatometer: fetched?.critic !== undefined ? fetched.critic : stored.tomatometer ?? null,
    popcornmeter: fetched?.audience ?? stored.popcornmeter ?? null,
  }

  return (
    <div className="card">
      <button
        className="card-main"
        onClick={() => onOpenMovie?.(movie)}
        style={{ cursor: onOpenMovie ? 'pointer' : 'default' }}
      >
        <Poster src={posterUrl(movie.posterPath)} />
        <div className="card-body">
          <div className="card-title" data-testid="watchlist-title">{movie.title}</div>
          <div className="card-meta">
            {movie.year !== null && <span>{movie.year}</span>}
            {typeof movie.tomatometer === 'number' && (
              <span className="score" title="Critic score"><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></span>
            )}
            {typeof movie.popcornmeter === 'number' && (
              <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
            )}
          </div>
          {streaming && (
            <div className="badges">
              {streaming.length === 0
                ? <span className="badges-empty">Not on your services</span>
                : <>
                    {streaming.slice(0, MAX_BADGES).map((k) => <Badge label={SERVICES[k].label} key={k} />)}
                    {streaming.length > MAX_BADGES && <Badge label={`+${streaming.length - MAX_BADGES}`} />}
                  </>}
            </div>
          )}
          <div className="card-meta added-by">
            Added by {addedByName} · {relativeAdded(entry.addedAt, now)}
          </div>
        </div>
      </button>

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
