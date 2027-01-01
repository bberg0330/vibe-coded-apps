import type { CSSProperties, PointerEvent } from 'react'
import type { PianoKeyPlace } from '../music/keyboard'
import { PianoKey } from './PianoKey'

type Props = {
  /** From left to right, starting on a C. */
  keys: readonly PianoKeyPlace[]
  /** The MIDI numbers of the keys that are down. */
  pressed: ReadonlySet<number>
  /** What to print on the keys from the first one up, if the computer's keyboard is in use. */
  computerLetters?: readonly string[] | null
  /** `finger` tells several fingers apart. One that slides to another key presses that too, without lifting. */
  onPress: (finger: number | string, midi: number) => void
  onLift: (finger: number | string) => void
}

/** How long a key is held down for someone who can only tap it. */
const TAP_MS = 400

/**
 * The on-screen piano (Figma "Piano"), for fingers and the mouse. Sliding
 * across the keys plays them. It fills the height it is given. CSS class: .piano
 */
export function Piano({ keys, pressed, computerLetters, onPress, onLift }: Props) {
  function follow(event: PointerEvent) {
    const key = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.piano-key')
    if (key && event.currentTarget.contains(key)) onPress(event.pointerId, Number(key.dataset.midi))
    else onLift(event.pointerId)
  }

  function tap(midi: number) {
    const finger = `tap ${midi}`
    onPress(finger, midi)
    setTimeout(() => onLift(finger), TAP_MS)
  }

  const lift = ({ pointerId }: PointerEvent) => onLift(pointerId)
  return (
    <div
      className="piano"
      role="group"
      aria-label="Piano"
      style={{ '--white-keys': keys.filter(({ isBlack }) => !isBlack).length } as CSSProperties}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        // So that a finger that leaves the piano is still followed, and its key let go.
        event.currentTarget.setPointerCapture(event.pointerId)
        follow(event)
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && follow(event)}
      onPointerUp={lift}
      onPointerCancel={lift}
      // Keeps the focus where it is, or the space bar would play the last key clicked.
      onMouseDown={(event) => event.preventDefault()}
      // A long press would open a menu.
      onContextMenu={(event) => event.preventDefault()}
    >
      {keys.map((place, index) => (
        <PianoKey
          key={place.midi}
          place={place}
          isPressed={pressed.has(place.midi)}
          computerLetter={computerLetters?.[index]}
          onTap={() => tap(place.midi)}
        />
      ))}
    </div>
  )
}
