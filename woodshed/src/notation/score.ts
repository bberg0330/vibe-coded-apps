import type { Pitch } from '../music/pitch'
import type { Clef } from '../music/staff'

/** One note to draw, a quarter note for now: nothing is in tempo until Phase 3. */
export type StaffNote = {
  /** As written, which for a guitar is an octave above where it sounds. */
  pitch: Pitch
  /**
   * `right` turns it green with a check; `current` points to it and highlights its column. `just-right` has the check
   * and the highlight, until the learner is asked for the next note.
   */
  mark?: 'right' | 'current' | 'just-right'
  /** What the learner played instead, written for the same instrument. A ✕ marks where it sits. */
  playedInstead?: Pitch
  /** A name to print with it, while the learner is still meeting the note. */
  label?: string
}

/** On a grand staff a note also says which staff it is on, since middle C can be written on both. */
export type GrandStaffNote = StaffNote & { staff: Clef }

type Measures<Note> = readonly (readonly Note[])[]

/** Music as the learner sees it: a staff, then measures with a barline between them. */
export type Score =
  | {
      staff: Clef
      measures: Measures<StaffNote>
      /** Notes that may come. The staff leaves room for them, so it stays put when the music changes. */
      room?: readonly StaffNote[]
    }
  | {
      /** Treble above bass, joined by a brace, as piano music is written. One note at a time, on either. */
      staff: 'grand'
      measures: Measures<GrandStaffNote>
      room?: readonly GrandStaffNote[]
      /** Names the hand that plays each staff, for lessons. */
      showsHands?: boolean
    }
