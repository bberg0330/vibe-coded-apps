/**
 * Finds the pitch of one note in a short stretch of sound, with the YIN method
 * (de Cheveigné and Kawahara, 2002): slide the sound along itself and find the
 * shortest shift at which it lines up with itself. That shift is one cycle.
 *
 * Pure, and free of allocation once created, because it runs on the audio
 * thread (see `listener.worklet.ts`).
 */

/** Just below B1, so a guitar tuned far too low is still heard. */
const LOWEST_HERTZ = 60
/** How long a stretch to compare, in seconds. About two cycles of the low E string. */
const WINDOW_SECONDS = 0.025
/** How badly the best shift may line up and still count as a note. 0 is perfect, 1 is noise. */
const MAX_MISMATCH = 0.15
/**
 * How close to the best shift an earlier one must come to be chosen instead.
 * Twice the cycle lines up as well as the cycle itself, so the earliest good
 * shift wins. But as a string fades, half its cycle nearly lines up too, which
 * would be heard an octave too high, so "good" has to mean nearly the best.
 */
const NEARLY_BEST = 0.04
/** Quieter than this is treated as silence. */
export const SILENCE = 0.003

export type PitchDetector = {
  /** How many samples `detect` needs. */
  size: number
  /** The frequency in hertz, or null for silence, noise or a chord. */
  detect: (samples: Float32Array) => number | null
}

export function createPitchDetector(sampleRate: number): PitchDetector {
  const window = Math.round(sampleRate * WINDOW_SECONDS)
  const longest = Math.ceil(sampleRate / LOWEST_HERTZ)
  const mismatch = new Float32Array(longest + 1)

  function detect(samples: Float32Array): number | null {
    if (levelOf(samples) < SILENCE) return null
    mismatch[0] = 1
    let total = 0
    let best = 1
    for (let shift = 1; shift <= longest; shift++) {
      let sum = 0
      for (let i = 0; i < window; i++) {
        const difference = samples[i]! - samples[i + shift]!
        sum += difference * difference
      }
      total += sum
      mismatch[shift] = total === 0 ? 1 : (sum * shift) / total
      best = Math.min(best, mismatch[shift]!)
    }
    if (best > MAX_MISMATCH) return null
    for (let shift = 2; shift < longest; shift++) {
      const here = mismatch[shift]!
      const isDip = here <= mismatch[shift - 1]! && here < mismatch[shift + 1]!
      if (isDip && here <= best + NEARLY_BEST) return sampleRate / lowestPoint(shift)
    }
    return null
  }

  /** Fits a curve through the dip, since a cycle is rarely a whole number of samples. */
  function lowestPoint(shift: number): number {
    const before = mismatch[shift - 1]!
    const after = mismatch[shift + 1]!
    const curve = before - 2 * mismatch[shift]! + after
    return curve === 0 ? shift : shift + (before - after) / (2 * curve)
  }

  return { size: window + longest, detect }
}

/** Loudness as the root mean square of the samples, from 0 to 1. */
export function levelOf(samples: Float32Array): number {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}
