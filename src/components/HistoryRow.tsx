import { posterUrl } from '../api/tmdb'
import { HistoryMenu } from './HistoryMenu'
import { IconButton } from './IconButton'
import { useLayoutEffect, useRef, useState } from 'react'
import { Poster } from './Poster'
import { useCurrentScores } from '../hooks/useCurrentScores'
import { RatingPicker } from './RatingPicker'
import { canSeeOthers, pickLabel, ratingOf, ratingPhrase } from '../data/ratings'
import type { DatedWatch } from '../data/history'
import type { Profile } from '../data/profiles'
import type { Rating } from '../types'

/** "You ❤️ · Brian 👍 · your pick": your rating, others' once you can see them, and the picker. */
export function ratingsSummary(entry: DatedWatch, me: string, profiles: Profile[]): string[] {
  const parts: string[] = []
  const mine = ratingOf(entry, me)
  if (mine) parts.push(ratingPhrase('You', mine))
  if (canSeeOthers(entry, me)) {
    for (const p of profiles) {
      const r = p.id === me ? undefined : entry.ratings?.[p.id]
      if (r) parts.push(ratingPhrase(p.name, r))
    }
  }
  const pick = pickLabel(entry, me, profiles)
  if (pick) parts.push(pick)
  return parts
}

/**
 * One row in the History list, plus its own dropdown menu. A div, not a
 * `<button class="card">` — as a button every row inherited the UA default
 * border and shrank to fit its own content, so the list rendered as a ragged
 * staircase. The tap target is the `.card-main` button inside, matching
 * `MovieCard`. Menu-open/deleting state is lifted to `HistoryScreen`, the
 * same way `TonightRow` receives `cancelling` as a prop — only one row's menu
 * can be open at a time, so the screen owns that, not each row.
 *
 * With `rating`, a line under the meta shows the ratings and whose pick it
 * was (Figma 03 Screens · 16, frame 5); before you've rated, it starts with
 * "Rate it →", which opens a RatingPicker under the row.
 */
export function HistoryRow({
  entry, count, onOpenMovie, isMenuOpen, isDeleting, onToggleMenu, onDelete, onMoveToSeenBefore, onChangePick, rating,
}: {
  /** Opens Whose pick?: from the ⋯ menu, and from the pick on the ratings line. Omit to hide both. */
  onChangePick?: () => void
  rating?: { me: string; profiles: Profile[]; onRate: (rating: Rating | null) => void; pending?: boolean }
  entry: DatedWatch
  count: number
  onOpenMovie?: (movie: DatedWatch['movie']) => void
  isMenuOpen: boolean
  isDeleting: boolean
  onToggleMenu: () => void
  onDelete: () => void
  /** Omit to hide "Move to Seen before" from the menu. */
  onMoveToSeenBefore?: () => void
}) {
  // Today's scores, not the ones stored the night it was watched (same as WatchlistRow).
  const movie = useCurrentScores(entry.movie)
  const poster = posterUrl(movie.posterPath)
  const [rateOpen, setRateOpen] = useState(false)
  const summary = rating ? ratingsSummary(entry, rating.me, rating.profiles) : []
  const unrated = rating !== undefined && ratingOf(entry, rating.me) === undefined
  // The pick, always last in the summary, becomes a link to Whose pick? (Figma 03 Screens · 22).
  const pick = rating ? pickLabel(entry, rating.me, rating.profiles) : null
  const pickLink = pick !== null && onChangePick !== undefined
  const beforePick = pickLink ? summary.filter((part) => part !== pick) : summary
  const pickButton = pickLink && (
    <button className="link history-rate-link history-pick-link" aria-label={`Change whose pick, ${pick}`} onClick={onChangePick}>
      {pick} <span aria-hidden="true">✎</span>
    </button>
  )
  // A link can't sit inside the row's own button, so a rated row with one renders its line outside it, like "Rate it →".
  const lineOutside = rating !== undefined && (unrated || pickLink)
  // That line is laid over an invisible copy inside the row (the slot), so the row keeps its
  // Figma height instead of growing a line. Not while the RatingPicker is open: that sits below.
  const overlay = lineOutside && !rateOpen
  const cardRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const [lineTop, setLineTop] = useState<number | null>(null)
  useLayoutEffect(() => {
    const card = cardRef.current, slot = slotRef.current
    if (!overlay || !card || !slot) { setLineTop(null); return }
    const place = () => setLineTop(slot.getBoundingClientRect().top - card.getBoundingClientRect().top)
    place()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(place)
    observer.observe(card)
    observer.observe(slot)
    return () => observer.disconnect()
  }, [overlay])
  // The visible line's parts, in order: built once so the slot can't drift from it.
  const lineParts = [...(unrated ? ['Rate it →'] : []), ...beforePick, ...(pickLink ? [`${pick} ✎`] : [])]
  const slotText = lineParts.join(' · ')
  const lineStyle = overlay && lineTop !== null ? { top: lineTop } : undefined

  return (
    <div className="history-row">
      <div ref={cardRef} className={['card', lineOutside && 'has-rate', overlay && 'has-overlay'].filter(Boolean).join(' ')}>
        <button
          className="card-main"
          onClick={() => onOpenMovie?.(movie)}
          style={{ cursor: onOpenMovie ? 'pointer' : 'default' }}
        >
          <Poster src={poster} />
          <div className="card-body">
            <div className="card-title" data-testid="history-title">{entry.movie.title}</div>
            <div className="card-meta">
              <span>{new Date(entry.watchedAt).toLocaleDateString()}</span>
              {typeof movie.tomatometer === 'number' && (
                <span className="score" title="Critic score"><span aria-hidden="true">🍅</span> {movie.tomatometer}%<span className="sr-only"> critic score</span></span>
              )}
              {/*
                * Guard on the value, not just on null: entries written
                * before this field existed have no key at all, and
                * `undefined !== null` used to render a bare "%".
                * ⭐ rather than 🍿 — the number is IMDb's user rating,
                * not Rotten Tomatoes' Popcornmeter.
                */}
              {typeof movie.popcornmeter === 'number' && (
                <span className="score" title="IMDb user rating"><span aria-hidden="true">⭐</span> {movie.popcornmeter}%<span className="sr-only"> audience score</span></span>
              )}
              {count > 1 && <span className="rewatch">watched {count}×</span>}
            </div>
            {entry.discoveredVia && (
              <div className="card-meta">
                via {entry.discoveredVia.viaActor.name},
                {' '}from {entry.discoveredVia.fromMovie.title}
              </div>
            )}
            {overlay && (
              <div ref={slotRef} className="history-ratings history-line-slot" aria-hidden="true">{slotText}</div>
            )}
            {rating && !lineOutside && summary.length > 0 && (
              <div className="history-ratings" data-testid="history-ratings">{summary.join(' · ')}</div>
            )}
          </div>
        </button>

        <div className="card-actions">
          <IconButton
            icon="⋮"
            iconSize={21}
            ariaLabel={`Menu for ${entry.movie.title}`}
            onClick={(e) => {
              e.stopPropagation()
              onToggleMenu()
            }}
          />
        </div>
        {rating && !unrated && pickLink && (
          <div className="history-rate-inline" style={lineStyle}>
            <div className="history-ratings" data-testid="history-ratings">
              {beforePick.length > 0 && <>{beforePick.join(' · ')} · </>}{pickButton}
            </div>
          </div>
        )}
        {rating && unrated && (
          <div className="history-rate-inline" style={lineStyle}>
            {!rateOpen ? (
              <div className="history-ratings">
                <button className="link history-rate-link" aria-expanded={false} onClick={() => setRateOpen(true)}>
                  Rate it →<span className="sr-only"> {entry.movie.title}</span>
                </button>
                {beforePick.length > 0 && <> · {beforePick.join(' · ')}</>}
                {pickButton && <> · {pickButton}</>}
              </div>
            ) : (
              <RatingPicker
                fill
                allowNotWatched
                label={`Your rating of ${entry.movie.title}`}
                value={undefined}
                disabled={rating.pending}
                onChange={(r) => { rating.onRate(r); setRateOpen(false) }}
              />
            )}
          </div>
        )}
      </div>

      {isMenuOpen && (
        <HistoryMenu onChangePick={onChangePick} hasPick={entry.pickedBy !== undefined} onMoveToSeenBefore={onMoveToSeenBefore} onDelete={onDelete} isDeleting={isDeleting} />
      )}
    </div>
  )
}
