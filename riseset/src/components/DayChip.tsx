/**
 * One day in the week strip (Figma "Day Chip"), 44x80pt (40x72 in a compact strip). Active nights are
 * filled amber and today is filled accent; the dot shows the night type (active or recovery) so the
 * state never relies on fill colour alone. CSS class: .day-chip
 */
export function DayChip({ day, date, active, today = false }: { day: string; date: number; active: boolean; today?: boolean }) {
  return (
    <li className={`day-chip${active ? ' day-chip--active' : ''}${today ? ' day-chip--today' : ''}`} aria-current={today ? 'date' : undefined}>
      <span className="caption">{day}</span>
      <span className="day-chip__date">{date}</span>
      <span className="day-chip__dot" role="img" aria-label={active ? 'Active night' : 'Recovery night'} />
    </li>
  )
}
