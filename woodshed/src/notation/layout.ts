import { accidentalSigns, staffStep, type AccidentalSign, type Clef } from '../music/staff'
import type { Score, StaffNote } from './score'

/**
 * Decides where everything on a staff goes, so that it can be tested without a
 * browser. VexFlow then draws the music at these places and `Staff` the marks.
 *
 * The rules below are in staff spaces (the gap between two lines), with heights
 * counted down from the top line, which makes the bottom line 4. The finished
 * Layout is in pixels.
 */

export type Frame = {
  widthPx: number
  heightPx: number
  /** The staff space to use if everything fits. */
  spacePx: number
  /** The line height of the note names. */
  labelPx: number
  /** How far the music stays from the sides. */
  paddingPx: number
  /** The lines run on past the padding to both edges, so the staff has no ends. */
  isEdgeToEdge: boolean
}

/** Places in pixels. */
export type Layout = {
  space: number
  /** The top line of the staff. */
  top: number
  lineStart: number
  lineEnd: number
  clefLeft: number
  /** Between measures, and at both ends of a staff that has them. */
  barlines: readonly number[]
  /** In the order of the score's notes. */
  notes: readonly NotePlace[]
  /** The middle of the row of checks and pointers. */
  markRow: number
  labelMiddle: number
  column: { width: number; top: number; height: number }
}

export type NotePlace = {
  note: StaffNote
  sign: AccidentalSign | null
  /** The middle of its notehead. */
  x: number
  /** Where the ✕ goes, or null for none. */
  wrong: { x: number; y: number } | null
}

const BOTTOM_LINE = 4
const CLEF_LEFT = 0.6
const CLEF_INK: Record<Clef, { top: number; bottom: number }> = {
  treble: { top: -1.4, bottom: 5.65 },
  bass: { top: 0, bottom: 3.3 },
}
/** From the start of the lines to the first note's share of the width. */
const NOTES_LEFT = 4.1
/** The least room a note gets: enough for its column and ✕, and for a sign in front of the next note. */
const MIN_NOTE_WIDTH = 2.5
const MIN_NOTE_WIDTH_WITH_SIGNS = 3.4
/** Kept clear at the top and bottom when the music has to shrink. */
const MARGIN = 0.3
const HEAD_HALF = 0.5
const STEM = 3.5
/** Steps from the bottom line to the middle one, where stems change direction. */
const MIDDLE_STEP = 4
/** How far a sign reaches from the middle of its note. */
const SIGN_REACH: Record<AccidentalSign, { above: number; below: number }> = {
  '#': { above: 1.4, below: 1.4 },
  b: { above: 1.8, below: 0.75 },
  n: { above: 1.4, below: 1.4 },
}
const MARK_HEIGHT = 0.64
/** The marks sit this far above the staff, or higher to clear a high note. */
const MARK_ROW = -1.72
const MARK_GAP = 0.3
const LABEL_GAP = 0.7
const LABEL_STEM_GAP = 0.15
const COLUMN_WIDTH = 2.6
const COLUMN_PADDING = 0.56
const COLUMN_BOTTOM = 6
/** From the middle of a notehead to the middle of the ✕ beside it. */
const WRONG_RIGHT = 0.95

export function layOut(score: Score, frame: Frame): Layout {
  const notes = score.measures.flat()
  const signs = score.measures.flatMap((measure) => accidentalSigns(measure.map(({ pitch }) => pitch)))
  const left = frame.paddingPx
  const right = frame.widthPx - frame.paddingPx

  const ink = notes.map(({ pitch }, index) => inkOf(staffStep(pitch, score.clef), signs[index]!))
  const highest = Math.min(CLEF_INK[score.clef].top, ...ink.map(({ top }) => top))
  const lowest = Math.max(BOTTOM_LINE, ...ink.map(({ bottom }) => bottom))

  const hasMarks = notes.some(({ mark }) => mark)
  const highestNote = Math.min(...ink.map(({ top }) => top))
  const markRow = Math.min(MARK_ROW, highestNote - MARK_GAP - MARK_HEIGHT / 2)
  const above = hasMarks ? Math.min(highest, markRow - MARK_HEIGHT / 2) : highest

  const hasLabels = notes.some(({ label }) => label)
  const labelTop = Math.max(BOTTOM_LINE + LABEL_GAP, lowest + LABEL_STEM_GAP)
  const clefBottom = CLEF_INK[score.clef].bottom
  const labelsPx = hasLabels ? frame.labelPx : 0

  const minNoteWidth = signs.some(Boolean) ? MIN_NOTE_WIDTH_WITH_SIGNS : MIN_NOTE_WIDTH
  const space = Math.min(
    frame.spacePx,
    (right - left) / (NOTES_LEFT + minNoteWidth * notes.length),
    frame.heightPx / (Math.max(lowest, clefBottom) - above + 2 * MARGIN),
    (frame.heightPx - labelsPx) / ((hasLabels ? labelTop : lowest) - above + 2 * MARGIN),
  )
  const below = Math.max(lowest * space, clefBottom * space, hasLabels ? labelTop * space + labelsPx : 0)
  // Centered by what is drawn, not by the lines, or a tall clef would look low.
  const top = (frame.heightPx - below - above * space) / 2

  const start = left + NOTES_LEFT * space
  const noteWidth = (right - start) / notes.length
  const innerBarlines = notesBeforeBarlines(score).map((count) => start + count * noteWidth)
  const columnBottom = Math.max(top + Math.max(COLUMN_BOTTOM, lowest) * space, hasLabels ? top + below : 0)
  const ends = frame.isEdgeToEdge
    ? { lineStart: 0, lineEnd: frame.widthPx, barlines: innerBarlines }
    : { lineStart: left, lineEnd: right, barlines: [left, ...innerBarlines, right] }
  const column = frame.isEdgeToEdge
    ? { top: 0, bottom: frame.heightPx }
    : {
        top: Math.max(0, top + (markRow - MARK_HEIGHT / 2 - COLUMN_PADDING) * space),
        bottom: Math.min(frame.heightPx, columnBottom + COLUMN_PADDING * space),
      }

  return {
    space,
    top,
    ...ends,
    clefLeft: left + CLEF_LEFT * space,
    notes: notes.map((note, index) => {
      const x = start + (index + 0.5) * noteWidth
      return { note, sign: signs[index]!, x, wrong: wrongPlace(note, x) }
    }),
    markRow: top + markRow * space,
    labelMiddle: top + labelTop * space + frame.labelPx / 2,
    column: {
      width: Math.min(COLUMN_WIDTH * space, noteWidth),
      top: column.top,
      height: column.bottom - column.top,
    },
  }

  function wrongPlace({ playedInstead }: StaffNote, x: number) {
    if (!playedInstead) return null
    const y = top + heightOf(staffStep(playedInstead, score.clef)) * space
    // A note far from the one asked for would be outside the paper, so its ✕ stops at the edge.
    const edge = HEAD_HALF * space
    return { x: x + WRONG_RIGHT * space, y: Math.min(Math.max(y, edge), frame.heightPx - edge) }
  }
}

/** How many notes come before each barline that has measures on both sides. */
function notesBeforeBarlines({ measures }: Score): number[] {
  let count = 0
  return measures.slice(0, -1).map((measure) => (count += measure.length))
}

function heightOf(step: number): number {
  return BOTTOM_LINE - step / 2
}

/** What a note covers. Stems of notes off the staff reach back to the middle line. */
function inkOf(step: number, sign: AccidentalSign | null): { top: number; bottom: number } {
  const y = heightOf(step)
  const middle = heightOf(MIDDLE_STEP)
  const above = sign ? SIGN_REACH[sign].above : HEAD_HALF
  const below = sign ? SIGN_REACH[sign].below : HEAD_HALF
  return step >= MIDDLE_STEP
    ? { top: y - above, bottom: Math.max(y + STEM, y + below, middle) }
    : { top: Math.min(y - STEM, y - above, middle), bottom: y + below }
}
