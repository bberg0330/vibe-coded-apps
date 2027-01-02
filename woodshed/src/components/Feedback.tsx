import { CheckIcon, CrossIcon, MicrophoneIcon, PianoIcon } from './icons'

/** `listening` is the microphone waiting, `ready` the on-screen piano. */
export const FEEDBACK_ICONS = {
  listening: MicrophoneIcon,
  ready: PianoIcon,
  right: CheckIcon,
  wrong: CrossIcon,
}
export type FeedbackState = keyof typeof FEEDBACK_ICONS

type Props = {
  state: FeedbackState
  /** What the app heard. */
  headline: string
  /** What to do next. */
  detail: string
}

/**
 * What the app heard, in one line, and what to do next (Figma "Feedback").
 * Screen readers announce it. Turns compact by itself on a phone. CSS class:
 * .feedback
 */
export function Feedback({ state, headline, detail }: Props) {
  const Icon = FEEDBACK_ICONS[state]
  return (
    <div className={`feedback feedback--${state}`} role="status">
      <Icon className="feedback__icon" />
      <div>
        <p className="feedback__headline">{headline}</p>
        <p className="feedback__detail">{detail}</p>
      </div>
    </div>
  )
}
