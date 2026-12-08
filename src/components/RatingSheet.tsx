import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { Poster } from './Poster'
import { RatingPicker } from './RatingPicker'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { nightLabel, othersLine, pickLabel, ratingOf } from '../data/ratings'
import type { Profile } from '../data/profiles'
import type { Rating, WatchEntry } from '../types'

const TITLE = 'How was movie night?'

type Watch = WatchEntry & { watchedAt: string }

/**
 * The rating prompt, on the next app open after a ✓ film is over: up to five
 * unrated movie nights, each with 👎 👍 ❤️ Didn't watch. A tap saves at once
 * and reveals the other person's rating. Skip, the scrim, Escape or Done all
 * close it, and every film still unrated is never asked about again.
 * Figma: 03 Screens · 16 (frames 3 and 4). .sheet.rating-sheet
 */
export function RatingSheet({
  watches, me, profiles, onRate, onClose, isPending,
}: {
  /** The films asked about, newest first. Kept as they were at open, read fresh for ratings. */
  watches: Watch[]
  me: string
  profiles: Profile[]
  onRate: (watch: Watch, rating: Rating | null) => void
  /** Closing for any reason; the caller marks unrated films as skipped. */
  onClose: () => void
  isPending: (watch: Watch) => boolean
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet rating-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{TITLE}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Skip</button>
        </div>
        <p className="rating-sheet-intro">Rate what you watched. You’ll see the other ratings once you’ve answered.</p>
        {watches.map((w) => {
          const pick = pickLabel(w, me, profiles)
          const others = othersLine(w, me, profiles)
          return (
            <div className="rate-row" key={`${w.movie.tmdbId}:${w.watchedAt}`}>
              <div className="rate-row-film">
                <Poster src={posterUrl(w.movie.posterPath)} />
                <div className="rate-row-text">
                  <span className="rate-row-title">{w.movie.title}</span>
                  <span className="rate-row-meta">{[nightLabel(w.watchedAt), pick].filter(Boolean).join(' · ')}</span>
                </div>
              </div>
              <RatingPicker
                label={`Your rating of ${w.movie.title}`}
                value={ratingOf(w, me)}
                allowNotWatched
                disabled={isPending(w)}
                onChange={(r) => onRate(w, r)}
              />
              {others && <span className="rate-row-others">{others}</span>}
            </div>
          )
        })}
        <Button className="rating-sheet-done" onClick={onClose}>Done</Button>
      </div>
    </>
  )
}
