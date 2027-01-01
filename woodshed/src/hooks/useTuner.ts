import { useEffect, useRef, useState } from 'react'
import { audioContext } from '../audio/context'
import { guitar } from '../audio/guitar'
import type { Sound } from '../audio/instrument'
import { chooseString, hear, pluck, startTuning, verdictOn } from '../engine/tuner'
import type { Microphone } from '../input/microphone'
import { openMidi, STANDARD_TUNING, type GuitarString } from '../music/tuning'

/** Seconds after our own sound ends before the microphone is trusted again: a room echoes. */
const ECHO = 0.3

/** How the learner's last ask to hear a string went, until a string is plucked or picked. */
export type StringSound = 'silent' | 'playing' | 'failed'

/** Tunes a guitar in standard tuning by what the microphone hears. */
export function useTuner(microphone: Microphone) {
  const [tuner, setTuner] = useState(() => startTuning(STANDARD_TUNING))
  const [sound, setSound] = useState<StringSound>('silent')
  const playing = useRef<Sound | null>(null)
  /** The string to play once its recording has loaded. */
  const wanted = useRef<GuitarString | null>(null)
  // The microphone hears the speakers, and would find our own sound perfectly in tune.
  const deafUntil = useRef(0)

  useEffect(() => {
    // Ready before they are asked for. A failure matters only then, and is tried again.
    guitar()
      .load(openMidi(STANDARD_TUNING[0]), openMidi(STANDARD_TUNING.at(-1)!))
      .catch(() => {})
    const stopNotes = microphone.onNote(({ type, time }) => {
      if (type !== 'on' || time < deafUntil.current) return
      setSound('silent')
      setTuner(pluck)
    })
    const stopPitches = microphone.onPitch((reading) => {
      if (reading.time < deafUntil.current) return
      // The microphone reports all the time, so a failure stays to be read until a string is plucked.
      setSound((before) => (before === 'playing' ? 'silent' : before))
      setTuner((state) => hear(state, reading))
    })
    return () => {
      stopNotes()
      stopPitches()
      wanted.current = null
      playing.current?.stop()
    }
  }, [microphone])

  return {
    tuner,
    verdict: verdictOn(tuner),
    sound,
    choose(string: GuitarString) {
      wanted.current = null
      if (sound === 'playing') {
        playing.current?.stop()
        deafUntil.current = audioContext().currentTime + ECHO
      }
      setSound('silent')
      setTuner((state) => chooseString(state, string))
    },
    async play(string: GuitarString) {
      const midi = openMidi(string)
      wanted.current = string
      const isLoaded = await guitar()
        .load(midi, midi)
        .then(
          () => true,
          () => false,
        )
      // Another string was chosen, or the tuner left, while it loaded.
      if (wanted.current !== string) return
      wanted.current = null
      const started = isLoaded ? guitar().play(midi) : null
      if (!started) return setSound('failed')
      playing.current?.stop()
      playing.current = started
      deafUntil.current = started.end + ECHO
      setSound('playing')
      // It may be the string just tuned, which is no longer the one to pluck.
      setTuner((state) => chooseString(state, string))
    },
  }
}
