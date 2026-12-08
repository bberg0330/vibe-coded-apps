import { Button } from './Button'
import { STALE_MONTHS, filmCount } from '../data/watchlistPrune'

/**
 * Tidy-up prompt above the Watchlist: watched films still on the list
 * (Remove clears them) and films saved over six months ago (Review opens
 * the Review sheet). Each row shows only when it has films; the card hides
 * when neither does. Counts cover the whole shared list.
 * Figma: 03 Screens · 19 (frame 4). .prune-card
 */
export function PruneCard({ watched, stale, onRemoveWatched, onReview }: {
  watched: number
  stale: number
  onRemoveWatched: () => void
  onReview: () => void
}) {
  if (watched === 0 && stale === 0) return null
  return (
    <section className="prune-card" aria-label="Tidy the Watchlist">
      {watched > 0 && (
        <div className="prune-row">
          <div className="prune-text">
            <p className="prune-title">{filmCount(watched)} you’ve watched</p>
            <p className="prune-sub">Still on your Watchlist</p>
          </div>
          <Button variant="secondary" onClick={onRemoveWatched}>Remove</Button>
        </div>
      )}
      {stale > 0 && (
        <div className="prune-row">
          <div className="prune-text">
            <p className="prune-title">{stale} saved over {STALE_MONTHS} months ago</p>
            <p className="prune-sub">Still want to watch {stale === 1 ? 'it' : 'them'}?</p>
          </div>
          <Button variant="secondary" onClick={onReview}>Review</Button>
        </div>
      )}
    </section>
  )
}
