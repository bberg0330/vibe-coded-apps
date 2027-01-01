import { highestStart, keyName, LOWEST_START, MIDDLE_C, OCTAVE, pianoKeys } from '../music/keyboard'
import { fromMidi, spokenName } from '../music/pitch'
import type { Clef } from '../music/staff'
import type { GrandStaffNote, Score, StaffNote } from '../notation/score'

/** Both names of a black key, `F sharp or G flat`, and the one of a white key. */
export function allNames(midi: number): string {
  const flat = flatName(midi)
  return flat ? `${keyName(midi)} or ${flat}` : keyName(midi)
}

/** What a name alone doesn't tell a beginner, or null where there is nothing to add. */
export function aboutKey(midi: number): string | null {
  const flat = flatName(midi)
  if (flat) {
    const { letter } = fromMidi(midi)
    return `${keyName(midi)}: the black key just right of ${letter}. Also called ${flat}.`
  }
  return midi === MIDDLE_C ? keyName(midi) : null
}

function flatName(midi: number): string | null {
  const pitch = fromMidi(midi, 'flats')
  return pitch.accidental ? spokenName(pitch) : null
}

/**
 * The staff to show with the piano, and what a screen reader says for it: both
 * staffs, or on a phone the one for the octaves the piano is at. It has room
 * for every note it could show, so it stays put until the clef changes.
 */
export function pianoStaff(
  newest: number | null,
  start: number,
  whiteKeys: number,
  isGrand: boolean,
): { score: Score; label: string } {
  const heard = newest === null ? [] : [newest]
  if (isGrand) {
    const place = (midi: number): GrandStaffNote => ({ pitch: fromMidi(midi), staff: clefFrom(midi) })
    const score: Score = {
      staff: 'grand',
      measures: [heard.map(place)],
      room: [...playable('bass', whiteKeys), ...playable('treble', whiteKeys)].map(place),
    }
    return { score, label: labelFor(newest, newest === null ? null : clefFrom(newest)) }
  }
  // A note stays to be read after the piano has moved to where the other staff is used.
  const here = clefFrom(start)
  const other = here === 'treble' ? 'bass' : 'treble'
  const fits = newest === null || playable(here, whiteKeys).includes(newest)
  const clef = fits ? here : other
  const place = (midi: number): StaffNote => ({ pitch: fromMidi(midi) })
  const room = playable(clef, whiteKeys).map(place)
  return { score: { staff: clef, measures: [heard.map(place)], room }, label: labelFor(newest, clef) }
}

/** Middle C and up is written on the treble staff. */
function clefFrom(midi: number): Clef {
  return midi >= MIDDLE_C ? 'treble' : 'bass'
}

/** The notes that the piano reaches from the starts that go with a staff. */
function playable(clef: Clef, whiteKeys: number): number[] {
  const [first, lastStart] =
    clef === 'treble' ? [MIDDLE_C, highestStart(whiteKeys)] : [LOWEST_START, MIDDLE_C - OCTAVE]
  const last = pianoKeys(lastStart, whiteKeys).at(-1)!.midi
  return Array.from({ length: last - first + 1 }, (_, index) => first + index)
}

function labelFor(newest: number | null, clef: Clef | null): string {
  if (newest === null) return 'An empty staff'
  return `${keyName(newest)} on the ${clef} staff`
}
