/**
 * The keys that play the piano, in semitones up from the C they start on: the middle
 * row is the white keys and the row above it the black ones. By where they are
 * on the keyboard (`code`), with the letter printed there on a US one.
 */
const PLAYING_KEYS = [
  ['KeyA', 'A'],
  ['KeyW', 'W'],
  ['KeyS', 'S'],
  ['KeyE', 'E'],
  ['KeyD', 'D'],
  ['KeyF', 'F'],
  ['KeyT', 'T'],
  ['KeyG', 'G'],
  ['KeyY', 'Y'],
  ['KeyH', 'H'],
  ['KeyU', 'U'],
  ['KeyJ', 'J'],
  ['KeyK', 'K'],
  ['KeyO', 'O'],
  ['KeyL', 'L'],
  ['KeyP', 'P'],
  ['Semicolon', ';'],
  ['Quote', '’'],
] as const
const OCTAVE_KEYS: Record<string, number> = { KeyZ: -1, KeyX: 1 }

/** What to print on each piano key, by its distance in semitones from the C the keyboard starts on. */
export const COMPUTER_LETTERS: readonly string[] = PLAYING_KEYS.map(([, letter]) => letter)

type Listeners = {
  /** `code` tells the computer's keys apart; `semitones` is how far the note is above the C the keyboard starts on. */
  onPress: (code: string, semitones: number) => void
  onLift: (code: string) => void
  onMove: (octaves: number) => void
  /** The browser won't say when keys that are down come up. */
  onLost: () => void
}

/** Plays the piano from the computer's keyboard, until the returned function is called. */
export function listenToComputerKeyboard({ onPress, onLift, onMove, onLost }: Listeners): () => void {
  function onKeyDown(event: KeyboardEvent) {
    // Shortcuts such as ⌘W stay the browser's.
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const semitones = PLAYING_KEYS.findIndex(([code]) => code === event.code)
    const octaves = OCTAVE_KEYS[event.code]
    if (semitones < 0 && !octaves) return
    // Firefox would open its search on an apostrophe.
    event.preventDefault()
    if (event.repeat) return
    if (octaves) onMove(octaves)
    else onPress(event.code, semitones)
  }

  function onKeyUp(event: KeyboardEvent) {
    // A Mac doesn't say when a key comes up while ⌘ is down.
    if (event.key === 'Meta') onLost()
    else onLift(event.code)
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onLost)
  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onLost)
  }
}
