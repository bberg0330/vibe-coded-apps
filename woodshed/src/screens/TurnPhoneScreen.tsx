import { Button } from '../components/Button'
import { PhoneTurningPicture } from '../components/icons'

/** Asks for the phone to be turned before practice starts, since no web page can turn it. CSS class: .screen--centered */
export function TurnPhoneScreen({ onStay }: { onStay: () => void }) {
  return (
    <main className="screen screen--centered">
      <PhoneTurningPicture />
      <h1 className="title">Turn your phone sideways</h1>
      <p className="body">
        Music reads left to right, so the notes need the width. If the screen doesn’t turn, switch off
        Portrait Orientation Lock in Control Center.
      </p>
      <Button variant="secondary" onClick={onStay}>
        Stay in portrait
      </Button>
    </main>
  )
}
