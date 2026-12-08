import { posterUrl } from '../api/tmdb'
import { Poster } from './Poster'
import { SectionHeading } from './SectionHeading'
import { SheetOption } from './SheetOption'
import { PickOption } from './PickOption'
import { RatingPicker } from './RatingPicker'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { Profile } from '../data/profiles'
import type { Movie, Rating } from '../types'

/** Asks a question, unlike the noun titles of the picker sheets: it wants a choice. */
const TITLE = 'When did you watch it?'
const PICK_TITLE = 'Whose pick was it?'

/**
 * The "Mark as watched" sheet a ✓ opens for a film with no history: which
 * film it is, then Tonight (a dated movie night) or Some time ago (an
 * undated "Seen before" entry). Picking a row applies it, like OptionSheet;
 * Cancel, the scrim or Escape closes with no change. A hairline sits between
 * the two rows. Figma: Mark as watched sheet. .sheet.mark-sheet
 *
 * Opened from a ✓ toast's Change (`pick`), it also asks Whose pick?; each tap
 * there saves at once, so the header says Close. Opened on Log a film
 * (`rating`), an optional rating row sits above "when", because picking a row
 * saves straight away. Figma: 03 Screens · 16 (frames 2 and 6).
 */
export function MarkWatchedSheet({
  movie, onTonight, onEarlier, onClose, tonightTicked = false, pick, rating, showWhen = true,
}: {
  /** False for History's "Change whose pick": only the pick question, never a move. */
  showWhen?: boolean
  movie: Movie
  /** Opened from "Not tonight?": Tonight is what's logged now, so it shows ticked. */
  tonightTicked?: boolean
  pick?: {
    profiles: Profile[]; selected: string | undefined; onSelect: (profileId: string) => void
    /** Whose turn it was that night, as "Brian’s" or "your"; omitted before the first recorded pick. */
    turnLabel?: string
  }
  rating?: { value: Rating | undefined; onChange: (rating: Rating | null) => void }
  onTonight: () => void
  onEarlier: () => void
  onClose: () => void
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  const title = showWhen ? TITLE : PICK_TITLE
  return (
    <>
      <button className="scrim" aria-label={`Close ${title}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={title}>
        <div className="topbar">
          <SectionHeading>{title}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>{pick ? 'Close' : 'Cancel'}</button>
        </div>
        <div className="mark-sheet-film">
          <Poster src={posterUrl(movie.posterPath)} />
          <div className="mark-sheet-film-text">
            <span className="mark-sheet-title">{movie.title}</span>
            {movie.year !== null && <span className="mark-sheet-year">{movie.year}</span>}
          </div>
        </div>
        {rating && (
          <>
            <p className="pick-label" aria-hidden="true">How was it? (optional)</p>
            <RatingPicker fill label={`How was ${movie.title}? (optional)`} value={rating.value} onChange={rating.onChange} />
          </>
        )}
        {showWhen && <div role="radiogroup" aria-label={TITLE}>
          <SheetOption
            label="Tonight"
            description="Goes in History with today's date"
            selected={tonightTicked}
            onSelect={onTonight}
          />
          <SheetOption
            label="Some time ago"
            description="Goes in Seen before, with no date"
            selected={false}
            onSelect={onEarlier}
          />
        </div>}
        {pick && (
          <>
            {showWhen && <p className="pick-label" id="mark-sheet-pick">Whose pick?</p>}
            <div className="pick-options" role="radiogroup" aria-label="Whose pick?">
              {pick.profiles.map((p) => (
                <PickOption key={p.id} name={p.name} selected={pick.selected === p.id} onSelect={() => pick.onSelect(p.id)} />
              ))}
            </div>
            <p className="pick-help">
              {pick.turnLabel
                ? `It was ${pick.turnLabel} turn. Change it if you swapped — the next turn follows.`
                : 'The next turn follows whoever picked.'}
            </p>
          </>
        )}
      </div>
    </>
  )
}
