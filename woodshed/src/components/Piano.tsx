import { useRef, type CSSProperties, type PointerEvent } from 'react'
import type { PianoKeyPlace } from '../music/keyboard'
import { PianoKey, type KeyState } from './PianoKey'

type Props = {
  /** From left to right, starting on a C. */
  keys: readonly PianoKeyPlace[]
  /** The MIDI numbers of the keys that are down. */
  pressed: ReadonlySet<number>
  /** Keys to mark in a drill, by MIDI number, whether or not they are down. */
  marks?: ReadonlyMap<number, KeyState>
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
export function Piano({ keys, pressed, marks, computerLetters, onPress, onLift }: Props) {
  const taps = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  function reach(event: PointerEvent, element: Element | null) {
    const key = element?.closest<HTMLElement>('.piano-key')
    if (key && event.currentTarget.contains(key)) onPress(event.pointerId, Number(key.dataset.midi))
    else onLift(event.pointerId)
  }

  function tap(midi: number) {
    const finger = `tap ${midi}`
    // A quick second tap plays it again, for its full length.
    clearTimeout(taps.current.get(midi))
    onLift(finger)
    onPress(finger, midi)
    taps.current.set(
      midi,
      setTimeout(() => onLift(finger), TAP_MS),
    )
  }

  const lift = ({ pointerId }: PointerEvent) => onLift(pointerId)
  return (
    <div
      className="piano"
      role="group"
      aria-label="Piano"
      style={whiteKeyCount(keys)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        // So that a finger that leaves the piano is still followed, and its key let go.
        event.currentTarget.setPointerCapture(event.pointerId)
        reach(event, event.target as Element)
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        // The event's own target is now the piano, wherever the finger is.
        reach(event, document.elementFromPoint(event.clientX, event.clientY))
      }}
      onPointerUp={lift}
      onPointerCancel={lift}
      // A button counts a held Enter as many clicks.
      onKeyDown={(event) => event.repeat && event.key === 'Enter' && event.preventDefault()}
      // Keeps the focus where it is, or the space bar would play the last key clicked.
      onMouseDown={(event) => event.preventDefault()}
      // A long press would open a menu.
      onContextMenu={(event) => event.preventDefault()}
    >
      {keys.map((place, index) => (
        <PianoKey
          key={place.midi}
          place={place}
          state={marks?.get(place.midi) ?? (pressed.has(place.midi) ? 'pressed' : 'rest')}
          computerLetter={computerLetters?.[index]}
          onTap={() => tap(place.midi)}
        />
      ))}
    </div>
  )
}

/**
 * The same piano, only to show which note was played on another instrument. Its
 * keys can't be pressed, and screen readers skip it: the feedback beside it says
 * the same. CSS class: .piano--picture
 */
export function PianoPicture({
  keys,
  graded,
}: {
  keys: readonly PianoKeyPlace[]
  /** The note to mark, if it is on these keys. */
  graded: { midi: number; state: 'right' | 'wrong' } | null
}) {
  return (
    <div className="piano piano--picture" style={whiteKeyCount(keys)} aria-hidden="true">
      {keys.map((place) => (
        <PianoKey
          key={place.midi}
          place={place}
          state={graded?.midi === place.midi ? graded.state : 'rest'}
        />
      ))}
    </div>
  )
}

function whiteKeyCount(keys: readonly PianoKeyPlace[]): CSSProperties {
  return { '--white-keys': keys.filter(({ isBlack }) => !isBlack).length } as CSSProperties
}
