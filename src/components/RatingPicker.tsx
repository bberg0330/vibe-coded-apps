import { RatingOption } from './RatingOption'
import { RATING_OPTIONS } from '../data/ratings'
import type { Rating } from '../types'

/**
 * The row of RatingOptions: 👎 👍 ❤️, plus "Didn't watch" when `allowNotWatched`.
 * Tapping the selected option again clears it. .rating-picker
 */
export function RatingPicker({
  value, onChange, label, allowNotWatched = false, disabled, fill = false,
}: {
  /** Stretch the emoji options to share the full width (film screen, Log a film). */
  fill?: boolean
  value: Rating | undefined
  onChange: (rating: Rating | null) => void
  /** Accessible name of the group, e.g. "Your rating of Heat". */
  label: string
  allowNotWatched?: boolean
  disabled?: boolean
}) {
  const pick = (r: Rating) => onChange(value === r ? null : r)
  return (
    <div className={fill ? 'rating-picker fill' : 'rating-picker'} role="radiogroup" aria-label={label}>
      {RATING_OPTIONS.map((o) => (
        <RatingOption
          key={o.value}
          glyph={o.glyph}
          label={o.label}
          spokenLabel={o.spoken}
          selected={value === o.value}
          disabled={disabled}
          onSelect={() => pick(o.value)}
        />
      ))}
      {allowNotWatched && (
        <RatingOption label="Didn’t watch" selected={value === 'notWatched'} disabled={disabled} onSelect={() => pick('notWatched')} />
      )}
    </div>
  )
}
