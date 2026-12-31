import { useId, useState } from 'react'
import { api } from '../lib/api'
import { Button } from './Button'
import { QuizOption } from './QuizOption'
import { Sheet } from './Sheet'

export type FeedbackTopic = 'broken' | 'idea' | 'other'
export type FeedbackScreen = 'learn' | 'shelf'

/** The longest note the API accepts. */
export const FEEDBACK_MAX = 1000

const TOPICS: { value: FeedbackTopic; label: string }[] = [
  { value: 'broken', label: 'Something’s broken' },
  { value: 'idea', label: 'An idea' },
  { value: 'other', label: 'Something else' },
]

/** What we send with a note: never shelf contents or skin answers. */
function feedbackContext(screen: FeedbackScreen) {
  return {
    screen,
    version: __APP_VERSION__,
    userAgent: navigator.userAgent,
    mode: document.documentElement.dataset.mode,
    standalone: typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches,
  }
}

type Status = 'editing' | 'sending' | 'sent' | 'error'

/** The Send feedback form inside a sheet; after sending it turns into a thank-you. */
export function FeedbackSheet({ screen, onClose }: { screen: FeedbackScreen; onClose: () => void }) {
  const id = useId()
  const [topic, setTopic] = useState<FeedbackTopic | null>(null)
  const [body, setBody] = useState('')
  const [status, setStatus] = useState<Status>('editing')
  const [error, setError] = useState('')
  const count = body.trim().length
  const canSend = !!topic && count > 0 && count <= FEEDBACK_MAX && status !== 'sending'

  async function send() {
    if (!canSend) return
    setStatus('sending')
    try {
      await api('feedback', { method: 'POST', body: { kind: 'note', topic, body: body.trim(), context: feedbackContext(screen) } })
      setStatus('sent')
    } catch {
      setError('Couldn’t send that. Your note is still here, so try again.')
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <Sheet labelledBy={`${id}-title`} onClose={onClose}>
        <h2 id={`${id}-title`} className="title-2" role="status">Thanks, that helps.</h2>
        <p className="subheadline secondary">We read every note. If we need more detail, we’ll get in touch through your account email.</p>
        <Button onClick={onClose}>Done</Button>
      </Sheet>
    )
  }

  return (
    <Sheet labelledBy={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`} className="title-2">Send feedback</h2>
      <p id={`${id}-topic`} className="footnote secondary">What’s it about?</p>
      <div role="radiogroup" aria-labelledby={`${id}-topic`} className="feedback__topics">
        {TOPICS.map((t) => (
          <QuizOption key={t.value} label={t.label} selected={topic === t.value} onSelect={() => setTopic(t.value)} />
        ))}
      </div>
      <textarea
        className="feedback__box body"
        aria-label="Your feedback"
        aria-describedby={`${id}-privacy ${id}-count`}
        placeholder="What happened, or what would help?"
        maxLength={FEEDBACK_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="feedback__meta">
        <p id={`${id}-privacy`} className="footnote secondary">We’ll include your account and which screen you’re on, so we can follow up.</p>
        <p id={`${id}-count`} className="footnote secondary feedback__count" aria-live={count > FEEDBACK_MAX - 100 ? 'polite' : 'off'}>
          {count.toLocaleString('en')} / {FEEDBACK_MAX.toLocaleString('en')}
        </p>
      </div>
      {status === 'error' && <p className="sheet__caution feedback__error subheadline" role="alert">{error}</p>}
      <Button disabled={!canSend} onClick={send}>
        {status === 'sending' ? 'Sending…' : status === 'error' ? 'Try again' : 'Send'}
      </Button>
    </Sheet>
  )
}

/**
 * The quiet "Send feedback" row at the bottom of Learn and Shelf (Figma
 * "Feedback Row"); opens the feedback sheet. CSS class: .feedback-row
 */
export function SendFeedback({ screen }: { screen: FeedbackScreen }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="feedback-row" onClick={() => setOpen(true)}>
        <span className="learn-row__text">
          <span className="body">Send feedback</span>
          <span className="footnote secondary">Something broken, or an idea? Tell us.</span>
        </span>
        <span className="learn-row__chevron" aria-hidden="true">›</span>
      </button>
      {open && <FeedbackSheet screen={screen} onClose={() => setOpen(false)} />}
    </>
  )
}
