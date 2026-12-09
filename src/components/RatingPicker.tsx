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
  /** Stretch the options to the full width. With Didn't watch, the emoji stay 64px and it takes the rest (Figma 03 Screens · 23). */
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
    <div className={['rating-picker', fill && 'fill', allowNotWatched && 'with-not-watched'].filter(Boolean).join(' ')} role="radiogroup" aria-label={label}>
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
