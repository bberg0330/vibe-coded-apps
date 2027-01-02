import { Button } from '../components/Button'
import type { MicrophoneProblem } from '../input/microphone'

type Props = {
  /** Why the last try failed, or null before the first one. */
  problem: MicrophoneProblem | null
  onTurnOn: () => void
  /** Offers the on-screen piano instead, where it will do. */
  onUsePiano?: () => void
  onBack: () => void
}

/** Asks for the microphone, and says what to do when it can't be used. CSS class: .message */
export function MicrophoneScreen({ problem, onTurnOn, onUsePiano, onBack }: Props) {
  const { title, body } = words(problem, browserName(navigator.userAgent))
  return (
    <main className="screen">
      <header className="top-bar">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
      </header>
      <div className="message" role={problem ? 'alert' : undefined}>
        <h1 className="message__title">{title}</h1>
        <p className="message__body">{body}</p>
        <div className="message__actions">
          <Button onClick={onTurnOn}>{problem ? 'Try again' : 'Turn on microphone'}</Button>
          {onUsePiano && (
            <Button variant="secondary" onClick={onUsePiano}>
              Use the on-screen piano
            </Button>
          )}
        </div>
      </div>
    </main>
  )
}

function words(problem: MicrophoneProblem | null, browser: string) {
  switch (problem) {
    case null:
      return {
        title: 'Let Woodshed hear your guitar',
        body: `${browser} will ask to use your microphone. Your playing is checked on this device. It’s never recorded or sent anywhere.`,
      }
    case 'blocked':
      return {
        title: `${browser} is blocking the microphone`,
        body:
          browser === 'Safari'
            ? 'Open Website Settings from Safari’s address bar and allow the microphone for Woodshed. Then try again.'
            : 'Open this site’s settings from the address bar and allow the microphone for Woodshed. Then try again.',
      }
    case 'missing':
      return {
        title: 'Woodshed can’t find a microphone',
        body: 'Check that one is connected and that no other app is using it. Then try again.',
      }
    case 'unsupported':
      return {
        title: 'The microphone didn’t start',
        body: 'Try again. If it still doesn’t start, update your browser and open Woodshed at its https address.',
      }
  }
}

/** Safari by name, since it is the one the learner uses. Other browsers put "Safari" in their name too. */
function browserName(userAgent: string): string {
  const isSafari = /Safari\//.test(userAgent) && !/Chrom|CriOS|FxiOS|Edg|OPR|Android/.test(userAgent)
  return isSafari ? 'Safari' : 'Your browser'
}
