import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { Poster } from './Poster'
import { RatingPicker } from './RatingPicker'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { canSeeOthers, describeRating, ratingOf } from '../data/ratings'
import type { Profile } from '../data/profiles'
import type { Rating, WatchEntry } from '../types'

const TITLE = 'How was movie night?'

type Watch = WatchEntry & { watchedAt: string }

/** "Last night", "Sat 5 Dec" — when the film was watched, relative to now. */
export function nightLabel(watchedAt: string, now = new Date()): string {
  const d = new Date(watchedAt)
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (days <= 0) return 'Tonight'
  if (days === 1) return 'Last night'
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString(undefined, sameYear
    ? { weekday: 'short', day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' })
}
function startOfDay(d: Date): number { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }

/** "your pick" / "Brian's pick", or null when nobody is recorded. */
export function pickLabel(entry: WatchEntry, me: string, profiles: Profile[]): string | null {
  if (!entry.pickedBy) return null
  if (entry.pickedBy === me) return 'your pick'
  const name = profiles.find((p) => p.id === entry.pickedBy)?.name
  return name ? `${name}’s pick` : null
}

/** Others' ratings of this viewing, "Brian: 👍 Liked it", once you can see them. */
export function othersLine(entry: WatchEntry, me: string, profiles: Profile[]): string | null {
  if (!canSeeOthers(entry, me)) return null
  const parts = profiles
    .filter((p) => p.id !== me && entry.ratings?.[p.id] !== undefined)
    .map((p) => `${p.name}: ${describeRating(entry.ratings![p.id])}`)
  return parts.length ? parts.join(' · ') : null
}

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
