import { useId, useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { CheckinKind } from '../lib/checkins'
import { FEEDBACK_MAX } from '../lib/feedback'
import { Button } from './Button'
import { QuizOption } from './QuizOption'
import { Sheet } from './Sheet'

type WouldMiss = 'very' | 'somewhat' | 'not'
const ANSWERS: { value: WouldMiss; label: string }[] = [
  { value: 'very', label: 'Very disappointed' },
  { value: 'somewhat', label: 'Somewhat disappointed' },
  { value: 'not', label: 'Not disappointed' },
]
const COPY: Record<CheckinKind, { card: string; sheet: string; thanks: string }> = {
  week1: { card: 'One week in. How’s it going?', sheet: 'One week in', thanks: 'Your answer goes straight to the team. We’ll ask again at four weeks.' },
  week4: { card: 'Four weeks in. How’s it going?', sheet: 'Four weeks in', thanks: 'Your answer goes straight to the team.' },
}

type Status = 'editing' | 'sending' | 'sent' | 'error'

function CheckinForm({ id, kind, onSent, onClose }: { id: string; kind: CheckinKind; onSent: () => void; onClose: () => void }) {
  const [wouldMiss, setWouldMiss] = useState<WouldMiss | null>(null)
  const [body, setBody] = useState('')
  const [status, setStatus] = useState<Status>('editing')
  const canSend = !!wouldMiss && status !== 'sending'

  async function send() {
    if (!canSend) return
    setStatus('sending')
    try {
      await api('feedback', { method: 'POST', body: { kind, wouldMiss, body: body.trim() } })
    } catch (e) {
      // Already answered (e.g. on another device) counts as done.
      if (!(e instanceof ApiError && e.status === 409)) { setStatus('error'); return }
    }
    setStatus('sent')
    onSent()
  }

  if (status === 'sent') {
    return (
      <>
        <h2 id={`${id}-title`} className="title-2" role="status">Thanks, that helps.</h2>
        <p className="subheadline secondary">{COPY[kind].thanks}</p>
        <Button onClick={onClose}>Done</Button>
      </>
    )
  }

  return (
    <>
      <h2 id={`${id}-title`} className="title-2">{COPY[kind].sheet}</h2>
      <p id={`${id}-q`} className="headline">How would you feel if you couldn’t use Riseset anymore?</p>
      <div role="radiogroup" aria-labelledby={`${id}-q`} className="feedback__topics">
        {ANSWERS.map((a) => (
          <QuizOption key={a.value} label={a.label} selected={wouldMiss === a.value} onSelect={() => setWouldMiss(a.value)} />
        ))}
      </div>
      <textarea
        className="feedback__box body"
        aria-label="What’s one thing we should change? (optional)"
        aria-describedby={`${id}-privacy ${id}-count`}
        placeholder="What’s one thing we should change? (optional)"
        maxLength={FEEDBACK_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="feedback__meta">
        <p id={`${id}-privacy`} className="footnote secondary">We’ll see this with your account. Skip the note if nothing comes to mind.</p>
        <p id={`${id}-count`} className="footnote secondary feedback__count" aria-live={body.length > FEEDBACK_MAX - 100 ? 'polite' : 'off'}>
          {body.length.toLocaleString('en')} / {FEEDBACK_MAX.toLocaleString('en')}
        </p>
      </div>
      {status === 'error' && <p className="sheet__caution feedback__error subheadline" role="alert">Couldn’t send that. Your note is still here, so try again.</p>}
      <Button disabled={!canSend} onClick={send}>
        {status === 'sending' ? 'Sending…' : status === 'error' ? 'Try again' : 'Send'}
      </Button>
    </>
  )
}

/**
 * The week 1 / week 4 check-in card on Today (a frame in Figma's "Week
 * check-ins" screens, not a component, so no Code Connect) and its sheet.
 * Answering hides it for good; "Not now" hides it until tomorrow.
 * CSS class: .note-card
 */
export function CheckinCard({ kind, onAnswered, onSnooze }: { kind: CheckinKind; onAnswered: () => void; onSnooze: () => void }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const close = () => { setOpen(false); if (sent) onAnswered() }
  return (
    <>
      <section className="note-card checkin-card" aria-labelledby={`${id}-card`}>
        <div className="note-card__text">
          <h2 id={`${id}-card`} className="headline">{COPY[kind].card}</h2>
          <p className="subheadline secondary">Two quick questions, under a minute. It helps us make Riseset better.</p>
          <div className="checkin-card__actions">
            <button type="button" className="checkin-card__action headline" onClick={() => setOpen(true)}>Answer</button>
            <button type="button" className="checkin-card__action checkin-card__action--quiet headline" onClick={onSnooze}>Not now</button>
          </div>
        </div>
      </section>
      {open && (
        <Sheet labelledBy={`${id}-title`} onClose={close}>
          <CheckinForm id={id} kind={kind} onSent={() => setSent(true)} onClose={close} />
        </Sheet>
      )}
    </>
  )
}
