/**
 * One product in a routine (Figma "Routine Step"), a 64pt row. Tapping the row
 * ticks it off; "Why" (48x44pt) opens the explanation sheet. Done steps fill
 * the circle and strike the name through, so the state never relies on colour
 * alone. CSS class: .routine-step
 */
export function RoutineStep({
  stepType,
  product,
  done,
  active = false,
  onToggle,
  onWhy,
}: {
  stepType: string
  product: string
  done: boolean
  /** Strong active: the step label is amber. */
  active?: boolean
  onToggle: () => void
  /** Leave out to hide "Why". */
  onWhy?: () => void
}) {
  return (
    <li className={`routine-step${done ? ' routine-step--done' : ''}`}>
      <button type="button" role="checkbox" aria-checked={done} className="routine-step__toggle" onClick={onToggle}>
        <svg className="routine-step__check" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
          {done ? <circle cx="14" cy="14" r="14" /> : <circle cx="14" cy="14" r="13" strokeWidth="2" />}
        </svg>
        <span className="routine-step__text">
          <span className={`caption${active && !done ? ' active-text' : ''}`}>{stepType}</span>
          <span className="routine-step__product">{product}</span>
        </span>
      </button>
      {onWhy && (
        <button type="button" className="routine-step__why" onClick={onWhy} aria-label={`Why ${product}`}>
          Why
        </button>
      )}
    </li>
  )
}
