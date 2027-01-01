/** Made-up guitar sounds for tests, so no recordings have to live in the repo. */
import { midiToFrequency } from '../music/frequency'

export const SAMPLE_RATE = 48_000

type Pluck = {
  midi: number
  /** Seconds from the start. */
  at: number
  /** Seconds from the start at which a finger stops the string. It rings on otherwise. */
  stopAt?: number
  loudness?: number
  /** How long the string rings, compared with a short pluck. */
  sustain?: number
}

/** Plucked strings: overtones get quieter going up, and the higher ones fade sooner. */
export function pluckedStrings(seconds: number, plucks: Pluck[]): Float32Array {
  const sound = new Float32Array(Math.round(seconds * SAMPLE_RATE))
  for (const { midi, at, stopAt = seconds, loudness = 0.2, sustain = 1 } of plucks) {
    const frequency = midiToFrequency(midi)
    const first = Math.round(at * SAMPLE_RATE)
    const end = Math.min(sound.length, Math.round(stopAt * SAMPLE_RATE))
    for (let overtone = 1; overtone <= 10; overtone++) {
      const turn = (2 * Math.PI * frequency * overtone) / SAMPLE_RATE
      const fade = (1 + overtone * 0.6) / sustain / SAMPLE_RATE
      for (let i = first; i < end; i++) {
        const age = i - first
        const edges = Math.min(1, age / 100, (end - i) / 500)
        sound[i]! += (loudness / overtone) * edges * Math.exp(-age * fade) * Math.sin(turn * age + overtone)
      }
    }
  }
  return sound
}

/** The same hiss every time, from -loudness to loudness. */
export function hiss(seconds: number, loudness: number): Float32Array {
  let seed = 1
  return new Float32Array(Math.round(seconds * SAMPLE_RATE)).map(() => {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return (seed / 2_147_483_648 - 1) * loudness
  })
}
