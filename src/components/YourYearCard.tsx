import { hours, plural } from '../data/yourYear'

/**
 * Rewind's link to the household's own year: "Your 2026 · 42 films · 81 hours".
 * Figma: 03 Screens · 20 (frame 1). .your-year-card
 */
export function YourYearCard({ year, films, minutes, onOpen }: {
  year: number
  films: number
  minutes: number
  onOpen: () => void
}) {
  return (
    <button type="button" className="your-year-card" onClick={onOpen}>
      <span className="your-year-text">
        <span className="your-year-title">Your {year}</span>
        <span className="your-year-meta">{plural(films, 'film')} · {plural(hours(minutes), 'hour')}</span>
      </span>
      <span className="your-year-chevron" aria-hidden="true">›</span>
    </button>
  )
}
