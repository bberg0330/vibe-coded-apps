import { openMidi, STANDARD_TUNING } from '../music/tuning'
import { pitchId } from '../music/pitch'
import { audioContext } from './context'
import type { Instrument } from './instrument'
import { createSampler, type Recording } from './sampler'

/** The six open strings, each retuned to its note, from the University of Iowa. Free for any use, so no credit is owed. */
export const GUITAR_RECORDINGS: readonly Recording[] = STANDARD_TUNING.map((string) => ({
  midi: openMidi(string),
  url: `/sounds/guitar/${pitchId(string.open)}.mp3`,
}))

/** Twice the piano's: strings are plucked one at a time, and a phone plays quietly while its microphone is on. */
const LOUDNESS = 0.14

let shared: Instrument | null = null

/** The app's one guitar, so that its recordings load once. Made for open strings. Ask for it first in a tap, like `audioContext`. */
export function guitar(): Instrument {
  shared ??= createSampler(audioContext(), GUITAR_RECORDINGS, LOUDNESS)
  return shared
}
