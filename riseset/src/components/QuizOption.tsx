/**
 * One quiz answer (Figma "Quiz Option"): a 56pt row with a radio or checkbox.
 * Selected state uses a 2pt accent border plus a filled indicator, so it never
 * relies on colour alone. CSS class: .quiz-option
 */
export function QuizOption({
  label,
  selected,
  onSelect,
  multiple = false,
  disabled = false,
}: {
  label: string
  selected: boolean
  onSelect: () => void
  multiple?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role={multiple ? 'checkbox' : 'radio'}
      aria-checked={selected}
      disabled={disabled}
      className={`quiz-option${selected ? ' quiz-option--selected' : ''}`}
      onClick={onSelect}
    >
      <span className="quiz-option__label">{label}</span>
      <span className={`quiz-option__mark${multiple ? ' quiz-option__mark--check' : ''}`} aria-hidden="true" />
    </button>
  )
}
