import { FEEDBACK_MAX } from '../lib/feedback'

/**
 * The free-text box with its privacy line and character count, shared by Send
 * feedback and the week check-ins. CSS classes: .feedback__box, .feedback__meta
 */
export function NoteField({ id, label, placeholder, privacy, value, onChange }: {
  id: string
  label: string
  placeholder: string
  privacy: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <>
      <textarea
        className="feedback__box body"
        aria-label={label}
        aria-describedby={`${id}-privacy ${id}-count`}
        placeholder={placeholder}
        maxLength={FEEDBACK_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="feedback__meta">
        <p id={`${id}-privacy`} className="footnote secondary">{privacy}</p>
        <p id={`${id}-count`} className="footnote secondary feedback__count" aria-live={value.length > FEEDBACK_MAX - 100 ? 'polite' : 'off'}>
          {value.length.toLocaleString('en')} / {FEEDBACK_MAX.toLocaleString('en')}
        </p>
      </div>
    </>
  )
}
