/**
 * Helpers for hearing a new note while older strings still ring. Two notes at
 * once line up with each other at a third, much lower pitch that nobody
 * played, so the pitch detector can't be trusted on the raw sound.
 */

/** A note's own tone must be at least this strong beside its loudest overtone. */
const OWN_TONE = 0.15
const OVERTONES_CHECKED = 8

/**
 * Removes notes of known pitch: sound that repeats every cycle disappears when
 * the previous cycle is subtracted from it. Writes the result over `samples`.
 * The start of the result is spoiled, by one cycle of each note removed.
 */
export function cancelNotes(samples: Float32Array, frequencies: readonly number[], sampleRate: number) {
  let start = 0
  for (const frequency of frequencies) {
    const cycle = sampleRate / frequency
    const whole = Math.floor(cycle)
    const part = cycle - whole
    start += whole + 1
    // Backwards, so each sample is compared with one not yet changed.
    for (let i = samples.length - 1; i >= start; i--) {
      samples[i] = samples[i]! - samples[i - whole]! * (1 - part) - samples[i - whole - 1]! * part
    }
  }
}

/** Whether the sound really contains a note's own tone or first overtone, and not just tones above it. */
export function hasOwnTone(samples: Float32Array, frequency: number, sampleRate: number): boolean {
  let own = 0
  let loudest = 0
  for (let n = 1; n <= OVERTONES_CHECKED && frequency * n < sampleRate / 2; n++) {
    const strength = strengthAt(samples, frequency * n, sampleRate)
    if (n <= 2) own = Math.max(own, strength)
    loudest = Math.max(loudest, strength)
  }
  return own >= OWN_TONE * loudest
}

/** How strong one frequency is: the Goertzel algorithm, with a Hann window to keep neighbours apart. */
function strengthAt(samples: Float32Array, frequency: number, sampleRate: number): number {
  const turn = 2 * Math.cos((2 * Math.PI * frequency) / sampleRate)
  const fade = (2 * Math.PI) / (samples.length - 1)
  let last = 0
  let beforeLast = 0
  for (let i = 0; i < samples.length; i++) {
    const next = samples[i]! * (0.5 - 0.5 * Math.cos(fade * i)) + turn * last - beforeLast
    beforeLast = last
    last = next
  }
  return Math.sqrt(Math.max(0, last * last + beforeLast * beforeLast - turn * last * beforeLast))
}
