import { Button } from './Button'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'

const TITLE = 'Rate past films'

/**
 * The one-time Home invitation to the "Rate past films" sweep, shown once per
 * profile when 5+ films are unrated. Start opens the sweep; Not now, the scrim
 * or Escape close it for good (History keeps its link).
 * Figma: 03 Screens · 17 (frame 2). .sheet.rate-past-prompt
 */
export function RatePastPrompt({ count, onStart, onClose }: { count: number; onStart: () => void; onClose: () => void }) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet rate-past-prompt" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <SectionHeading>{TITLE}</SectionHeading>
        <p className="rate-past-prompt-question">Rate {count} films you’ve seen?</p>
        <p className="rate-past-prompt-intro">About 2 minutes. Your ratings help pick films you’ll both enjoy.</p>
        <Button className="rate-past-prompt-start" onClick={onStart}>Start</Button>
        <button className="link tap-target rate-past-prompt-later" onClick={onClose}>Not now</button>
      </div>
    </>
  )
}
