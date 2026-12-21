import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons'
import { Button } from './Button'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { CATCH_UP_MAX, formatReleaseDate, releaseLabel, type ReleaseNote, type ReleaseRow } from '../data/releaseNotes'

/** Which releases the sheet is showing. */
export type WhatsNewKind = 'latest' | 'catchUp' | 'everything'

function Rows({ rows }: { rows: ReleaseRow[] }) {
  return (
    <ul className="whats-new-rows">
      {rows.map((row) => (
        <li className="whats-new-row" key={row.title}>
          <span className="whats-new-icon" aria-hidden="true">
            {row.icon ? <Icon name={row.icon} /> : row.glyph}
          </span>
          <span className="whats-new-copy">
            <strong>{row.title}</strong>
            <span>{row.body}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * The "What's new" bottom sheet: a headline, a subtitle, icon + title + one-line rows, and
 * "Got it". Usually one release, shown once and reopenable from Settings. After time away
 * (`catchUp`) it lists the newest unseen releases, capped at CATCH_UP_MAX with "Show N more",
 * which lists the rest in place and scrolls to the first one; from Settings (`everything`) it
 * lists every release. One release in either mode looks like the single sheet. "Got it", the scrim or Escape closes it; focus is held inside
 * while open (useDialogFocus). .whats-new
 */
export function WhatsNewSheet({ releases, kind = 'latest', since, onClose }: {
  /** Newest first. For `latest`, just the one. */
  releases: ReleaseNote[]
  kind?: WhatsNewKind
  /** Catch-up: the date (ISO) of the last release this profile saw. */
  since?: string
  onClose: () => void
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  const single = kind === 'latest' || releases.length === 1
  const [expanded, setExpanded] = useState(false)
  const firstRevealed = useRef<HTMLElement>(null)
  const shown = kind === 'catchUp' && !expanded ? releases.slice(0, CATCH_UP_MAX) : releases
  const more = kind === 'catchUp' && !expanded ? releases.length - shown.length : 0
  // After "Show N more", bring the first newly listed release into view: the sheet stays open and the reader keeps their place.
  useEffect(() => {
    if (expanded) firstRevealed.current?.scrollIntoView?.({ block: 'start' })
  }, [expanded])
  const first = releases[0]
  const title = single ? first.title : kind === 'catchUp' ? 'Now showing: what you missed' : 'Now showing: everything new'
  const subtitle = single
    ? `${first.subtitle} · ${formatReleaseDate(first.date)}`
    : kind === 'catchUp'
      ? `${releases.length} new releases${since ? ` since ${formatReleaseDate(since)}` : ''}`
      : 'Every release, newest first'
  return (
    <>
      <button className="scrim" aria-label="Close what's new" tabIndex={-1} onClick={onClose} />
      <div className="sheet whats-new" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-labelledby="whats-new-title">
        <div className="whats-new-head">
          <h2 id="whats-new-title">{title}</h2>
          <p>{subtitle}</p>
        </div>
        {single ? <Rows rows={first.rows} /> : (
          <div className="whats-new-list">
            {shown.map((r, i) => (
              <section className="whats-new-release" key={r.id} aria-labelledby={`whats-new-${r.id}`} ref={i === CATCH_UP_MAX ? firstRevealed : undefined}>
                <h3 id={`whats-new-${r.id}`}>{releaseLabel(r.title)} <span>{formatReleaseDate(r.date)}</span></h3>
                <Rows rows={r.rows} />
              </section>
            ))}
          </div>
        )}
        {more > 0 && (
          <button className="whats-new-more" onClick={() => setExpanded(true)}>Show {more} more</button>
        )}
        <Button className="whats-new-done" onClick={onClose}>Got it</Button>
      </div>
    </>
  )
}
