/**
 * One answer to "How was it?": an emoji with a short label (👎 Nope, 👍 Liked,
 * ❤️ Loved) or a text-only "Didn't watch". Selected fills with --accent and
 * puts the emoji on a dark disc so yellow emoji stay visible. 56px tall.
 * A radio inside RatingPicker's radiogroup. Figma: RatingOption. .rating-option
 */
export function RatingOption({
  glyph, label, spokenLabel, selected, disabled, onSelect,
}: {
  /** Omit for the text-only kind ("Didn't watch"). */
  glyph?: string
  label: string
  /** What a screen reader says; defaults to `label`. */
  spokenLabel?: string
  selected: boolean
  disabled?: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={spokenLabel ?? label}
      disabled={disabled}
      className={['rating-option', glyph ? 'has-glyph' : 'text-only', selected && 'selected'].filter(Boolean).join(' ')}
      onClick={onSelect}
    >
      {glyph && <span className="rating-option-glyph" aria-hidden="true">{glyph}</span>}
      <span className="rating-option-label" aria-hidden="true">{label}</span>
    </button>
  )
}
