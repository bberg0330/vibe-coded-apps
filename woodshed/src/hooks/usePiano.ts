import { useEffect, useMemo, useRef, useState } from 'react'
import { audioContext, wakeAudio } from '../audio/context'
import type { Sound } from '../audio/instrument'
import { piano } from '../audio/piano'
import { playWhenSilenced } from '../audio/session'
import { COMPUTER_LETTERS, listenToComputerKeyboard } from '../input/computerKeyboard'
import { createFingers, type Finger } from '../input/fingers'
import { highestStart, LOWEST_START, MIDDLE_C, moveStart, pianoKeys } from '../music/keyboard'

/** Keys work in every state, but are only heard in `ready`. */
export type PianoSound = 'loading' | 'ready' | 'failed'

/** Call it in the tap that leads to the piano, even if another screen comes first: browsers keep sound asleep otherwise. */
export const wakeSound = wakeAudio

/**
 * An on-screen piano with so many white keys, played by fingers, the mouse and
 * the computer's keyboard. With `fixedStart` it stays on that C instead of
 * moving by octaves.
 */
export function usePiano(whiteKeys: number, fixedStart?: number) {
  const [fingers] = useState(() => createFingers(() => audioContext().currentTime))
  const [chosenStart, setChosenStart] = useState(MIDDLE_C)
  const [pressed, setPressed] = useState<ReadonlySet<number>>(new Set())
  const [newest, setNewest] = useState<number | null>(null)
  const [sound, setSound] = useState<PianoSound>('loading')
  const [attempt, setAttempt] = useState(0)
  const [hasUsedComputerKeyboard, setHasUsedComputerKeyboard] = useState(false)

  // A piano with more keys, after a phone is turned, can't start as high.
  const start = fixedStart ?? Math.min(chosenStart, highestStart(whiteKeys))
  const keys = useMemo(() => pianoKeys(start, whiteKeys), [start, whiteKeys])
  const last = keys.at(-1)!.midi
  const move = (octaves: number) => {
    if (fixedStart === undefined) setChosenStart(moveStart(start, octaves, whiteKeys))
  }

  useEffect(() => {
    const sounds = new Map<number, Sound | null>()
    const stopNotes = fingers.onNote(({ type, midi }) => {
      if (type === 'on') {
        sounds.set(midi, piano().play(midi))
        setNewest(midi)
      } else {
        sounds.get(midi)?.stop()
      }
      setPressed((before) => {
        const after = new Set(before)
        if (type === 'on') after.add(midi)
        else after.delete(midi)
        return after
      })
    })
    return () => {
      fingers.close()
      stopNotes()
    }
  }, [fingers])

  useEffect(() => playWhenSilenced(), [])

  useEffect(() => {
    let isStale = false
    const finish = (result: PianoSound) => () => {
      if (!isStale) setSound(result)
    }
    setSound('loading')
    piano().load(start, last).then(finish('ready'), finish('failed'))
    return () => {
      isStale = true
    }
  }, [start, last, attempt])

  // The newest of these, without putting the listeners on again for every one.
  const keyboard = useRef({ start, last, move })
  useEffect(() => {
    keyboard.current = { start, last, move }
  })
  useEffect(
    () =>
      listenToComputerKeyboard({
        onPress(code, semitones) {
          setHasUsedComputerKeyboard(true)
          const midi = keyboard.current.start + semitones
          if (midi <= keyboard.current.last) fingers.press(code, midi, 'computer keyboard')
        },
        onLift: fingers.lift,
        onMove: (octaves) => keyboard.current.move(octaves),
        onLost: fingers.liftAll,
      }),
    [fingers],
  )

  return {
    keys,
    pressed,
    /** The last key pressed, kept after it is let go. */
    newest,
    sound,
    /** What to print on the keys once the computer's keyboard is in use, from the first key up. */
    computerLetters: hasUsedComputerKeyboard ? COMPUTER_LETTERS : null,
    /** Calls a listener for every note, until the function it returns is called. */
    onNote: fingers.onNote,
    press: (finger: Finger, midi: number) => fingers.press(finger, midi, 'screen'),
    lift: fingers.lift,
    /** Each moves it one octave, and is missing where the piano ends. */
    lower: fixedStart === undefined && start > LOWEST_START ? () => move(-1) : undefined,
    higher: fixedStart === undefined && start < highestStart(whiteKeys) ? () => move(1) : undefined,
    tryAgain: () => setAttempt((count) => count + 1),
  }
}
