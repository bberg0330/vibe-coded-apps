import { useId, useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { CheckinKind, WouldMiss } from '../lib/feedback'
import { Button } from './Button'
import { NoteField } from './NoteField'
import { QuizOption } from './QuizOption'
import { Sheet } from './Sheet'

const ANSWERS: { value: WouldMiss; label: string }[] = [
  { value: 'very', label: 'Very disappointed' },
  { value: 'somewhat', label: 'Somewhat disappointed' },
  { value: 'not', label: 'Not disappointed' },
]
const COPY: Record<CheckinKind, { card: string; sheet: string; thanks: string }> = {
  week1: { card: 'One week in. How’s it going?', sheet: 'One week in', thanks: 'Your answer goes straight to the team. We’ll ask again at four weeks.' },
  week4: { card: 'Four weeks in. How’s it going?', sheet: 'Four weeks in', thanks: 'Your answer goes straight to the team.' },
}
const NOTE = 'What’s one thing we should change? (optional)'

/**
 * The week 1 / week 4 check-in card on Today (a frame in Figma's "Week
 * check-ins" screens, not a component, so no Code Connect). "Not now" hides it
 * until tomorrow. CSS class: .week-checkin
 */
export function WeekCheckinCard({ kind, onAnswer, onSnooze }: { kind: CheckinKind; onAnswer: () => void; onSnooze: () => void }) {
  const id = useId()
  return (
    <section className="note-card week-checkin" aria-labelledby={id}>
      <div className="note-card__text">
        <h2 id={id} className="headline">{COPY[kind].card}</h2>
        <p className="subheadline secondary">Two quick questions, under a minute. It helps us make Riseset better.</p>
        <div className="week-checkin__actions">
          <button type="button" className="week-checkin__action headline" onClick={onAnswer}>Answer</button>
          <button type="button" className="week-checkin__action week-checkin__action--quiet headline" onClick={onSnooze}>Not now</button>
        </div>
      </div>
    </section>
  )
}

/**
 * The check-in's questions. Rendered by App rather than Today, so a switch
 * from morning to night or a new day doesn't drop a half-written answer.
 * `onAnswered` fires as soon as the answer is saved.
 */
export function WeekCheckinSheet({ kind, onAnswered, onClose }: { kind: CheckinKind; onAnswered: () => void; onClose: () => void }) {
  const id = useId()
  const [wouldMiss, setWouldMiss] = useState<WouldMiss | null>(null)
  const [note, setNote] = useState('')
  const [status, setStatus] = useState<'editing' | 'sending' | 'sent' | 'error'>('editing')
  // Closed mid-send: out of sight until we know, and back with the answer intact if it failed.
  const [hidden, setHidden] = useState(false)

  async function send() {
    setStatus('sending')
    try {
      await api('feedback', { method: 'POST', body: { kind, wouldMiss, body: note.trim() } })
    } catch (e) {
      // Already answered (e.g. on another device) counts as done.
      if (!(e instanceof ApiError && e.status === 409)) {
        setStatus('error')
        setHidden(false)
        return
      }
    }
    setStatus('sent')
    onAnswered()
  }

  if (hidden) return null
  return (
    <Sheet labelledBy={`${id}-title`} onClose={() => { if (status === 'sending') setHidden(true); else onClose() }}>
      {status === 'sent' ? (
        <>
          <h2 id={`${id}-title`} className="title-2" role="status">Thanks, that helps.</h2>
          <p className="subheadline secondary">{COPY[kind].thanks}</p>
          <Button onClick={onClose}>Done</Button>
        </>
      ) : (
        <>
          <h2 id={`${id}-title`} className="title-2">{COPY[kind].sheet}</h2>
          <p id={`${id}-question`} className="headline">How would you feel if you couldn’t use Riseset anymore?</p>
          <div role="radiogroup" aria-labelledby={`${id}-question`} className="feedback__topics">
            {ANSWERS.map((a) => (
              <QuizOption key={a.value} label={a.label} selected={wouldMiss === a.value} onSelect={() => setWouldMiss(a.value)} />
            ))}
          </div>
          <NoteField id={id} label={NOTE} placeholder={NOTE} privacy="We’ll see this with your account. Skip the note if nothing comes to mind." value={note} onChange={setNote} />
          {status === 'error' && <p className="sheet__caution feedback__error subheadline" role="alert">Couldn’t send that. Your note is still here, so try again.</p>}
          <Button disabled={!wouldMiss || status === 'sending'} onClick={send}>
            {status === 'sending' ? 'Sending…' : status === 'error' ? 'Try again' : 'Send'}
          </Button>
        </>
      )}
    </Sheet>
  )
}
