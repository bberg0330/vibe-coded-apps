import { fromMidi, pitchId, toMidi, parsePitch } from '../music/pitch'
import { audioContext } from './context'
import type { Instrument } from './instrument'
import { createSampler, type Recording } from './sampler'

/** Every third note was recorded, so from C2 to E6 none is shifted by more than a semitone. */
const STEP = 3
const LOWEST = toMidi(parsePitch('C2'))
const HIGHEST = toMidi(parsePitch('D#6'))

/** Salamander Grand Piano by Alexander Holm, CC BY 3.0: wherever it can be heard, the app must credit it. */
export const PIANO_RECORDINGS: readonly Recording[] = Array.from(
  { length: (HIGHEST - LOWEST) / STEP + 1 },
  (_, index) => {
    const midi = LOWEST + index * STEP
    return { midi, url: `/sounds/piano/${pitchId(fromMidi(midi)).replace('#', 's')}.mp3` }
  },
)

let shared: Instrument | null = null

/** The app's one piano, so that its recordings load once. Made for C2 to E6. Ask for it first in a tap, like `audioContext`. */
export function piano(): Instrument {
  shared ??= createSampler(audioContext(), PIANO_RECORDINGS)
  return shared
}
