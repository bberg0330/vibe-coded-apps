import { useEffect, useRef, useState } from 'react'
import { audioContext } from '../audio/context'
import { playPluck } from '../audio/pluck'
import { chooseString, hear, startTuning, verdictOn } from '../engine/tuner'
import type { Microphone } from '../input/microphone'
import { openMidi, STANDARD_TUNING, type GuitarString } from '../music/tuning'

/** Seconds after our own sound ends before the microphone is trusted again: a room echoes. */
const ECHO = 0.3

/** Tunes a guitar in standard tuning by what the microphone hears. */
export function useTuner(microphone: Microphone) {
  const [tuner, setTuner] = useState(() => startTuning(STANDARD_TUNING))
  const [isPlaying, setIsPlaying] = useState(false)
  const deafUntil = useRef(0)

  useEffect(
    () =>
      microphone.onPitch(({ frequency, time }) => {
        // The microphone hears the speakers, and would find our own sound perfectly in tune.
        const isDeaf = time < deafUntil.current
        setIsPlaying(isDeaf)
        setTuner((state) => hear(state, { frequency: isDeaf ? null : frequency, time }))
      }),
    [microphone],
  )

  return {
    tuner,
    verdict: verdictOn(tuner),
    isPlaying,
    choose: (string: GuitarString) => setTuner((state) => chooseString(state, string)),
    play(string: GuitarString) {
      deafUntil.current = playPluck(audioContext(), openMidi(string)) + ECHO
      setIsPlaying(true)
    },
  }
}
