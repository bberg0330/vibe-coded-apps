import type { Pitch } from '../music/pitch'
import type { Clef } from '../music/staff'

/** One note to draw, a quarter note for now: nothing is in tempo until Phase 3. */
export type StaffNote = {
  /** As written, which for a guitar is an octave above where it sounds. */
  pitch: Pitch
  /** `right` turns it green with a check; `current` points to it and highlights its column. */
  mark?: 'right' | 'current'
  /** What the learner played instead, written for the same instrument. A ✕ marks where it sits. */
  playedInstead?: Pitch
  /** A name to print below, while the learner is still meeting the note. */
  label?: string
}

/** One staff of music, as the learner sees it: a clef, then measures with a barline between them. */
export type Score = {
  clef: Clef
  measures: readonly (readonly StaffNote[])[]
}
