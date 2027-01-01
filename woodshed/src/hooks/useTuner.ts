import { useEffect, useRef, useState } from 'react'
import { audioContext } from '../audio/context'
import { playPluck, type Pluck } from '../audio/pluck'
import { chooseString, hear, pluck, startTuning, verdictOn } from '../engine/tuner'
import type { Microphone } from '../input/microphone'
import { openMidi, STANDARD_TUNING, type GuitarString } from '../music/tuning'

/** Seconds after our own sound ends before the microphone is trusted again: a room echoes. */
const ECHO = 0.3

/** Tunes a guitar in standard tuning by what the microphone hears. */
export function useTuner(microphone: Microphone) {
  const [tuner, setTuner] = useState(() => startTuning(STANDARD_TUNING))
  const [isPlaying, setIsPlaying] = useState(false)
  const sound = useRef<Pluck | null>(null)
  // The microphone hears the speakers, and would find our own sound perfectly in tune.
  const deafUntil = useRef(0)

  useEffect(() => {
    const stopNotes = microphone.onNote(({ type, time }) => {
      if (type === 'on' && time >= deafUntil.current) setTuner(pluck)
    })
    const stopPitches = microphone.onPitch((reading) => {
      if (reading.time < deafUntil.current) return
      setIsPlaying(false)
      setTuner((state) => hear(state, reading))
    })
    return () => {
      stopNotes()
      stopPitches()
      sound.current?.stop()
    }
  }, [microphone])

  return {
    tuner,
    verdict: verdictOn(tuner),
    isPlaying,
    choose(string: GuitarString) {
      if (isPlaying) {
        sound.current?.stop()
        deafUntil.current = audioContext().currentTime + ECHO
        setIsPlaying(false)
      }
      setTuner((state) => chooseString(state, string))
    },
    play(string: GuitarString) {
      sound.current?.stop()
      sound.current = playPluck(audioContext(), openMidi(string))
      deafUntil.current = sound.current.end + ECHO
      setIsPlaying(true)
      // It may be the string just tuned, which is no longer the one to pluck.
      setTuner((state) => chooseString(state, string))
    },
  }
}
