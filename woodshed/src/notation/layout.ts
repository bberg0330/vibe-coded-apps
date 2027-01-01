import { accidentalSigns, staffStep, type AccidentalSign, type Clef } from '../music/staff'
import type { Pitch } from '../music/pitch'
import type { Score, StaffNote } from './score'

/**
 * Decides where everything on a staff goes, so that it can be tested without a
 * browser. VexFlow then draws the music at these places and `Staff` the marks.
 *
 * The rules below are in staff spaces (the gap between two lines), with heights
 * counted down from the top line of the music, which makes the bottom line of a
 * single staff 4. The finished Layout is in pixels.
 */

export type Frame = {
  widthPx: number
  heightPx: number
  /** The staff space to use if everything fits. */
  spacePx: number
  /** The line height of the note names. */
  labelPx: number
  /** The width kept for the names of the hands, if they are shown. */
  handsPx: number
  /** How far the music stays from the sides. */
  paddingPx: number
  /** How far it stays from the bottom, where a phone's home bar can be. */
  paddingBottomPx: number
  /** The lines run on past the padding to both edges, so the staff has no ends. A grand staff still starts at its brace. */
  isEdgeToEdge: boolean
}

/** Places in pixels. */
export type Layout = {
  space: number
  /** The top line of the music. */
  top: number
  /** From the top down: one, or the treble and bass of a grand staff. */
  staffs: readonly StaffPlace[]
  /** Joins the two staffs of a grand staff. */
  brace: { left: number; width: number } | null
  /** The names of the hands that play each staff, if they are shown. */
  hands: readonly { name: 'Right' | 'Left'; left: number; middle: number }[]
  lineStart: number
  lineEnd: number
  clefLeft: number
  /** Between measures, and at the ends of the staff that are on the paper. */
  barlines: readonly number[]
  /** In the order of the score's notes. */
  notes: readonly NotePlace[]
  /** The middle of the row of checks and pointers. */
  markRow: number
  labelMiddle: number
  column: { width: number; top: number; height: number }
}

export type StaffPlace = {
  clef: Clef
  /** Its top line. */
  top: number
}

export type NotePlace = {
  note: StaffNote
  /** The staff it is on. */
  clef: Clef
  sign: AccidentalSign | null
  /** The middle of its notehead. */
  x: number
  /** Where the ✕ goes, or null for none. */
  wrong: { x: number; y: number } | null
}

const BOTTOM_LINE = 4
/** The bass staff of a grand staff starts five spaces below the treble, so that middle C is clear of both. */
const BASS_TOP = 9
const GAP_MIDDLE = (BOTTOM_LINE + BASS_TOP) / 2
/** From the left of the brace to the start of the lines. */
const BRACE_ROOM = 1.3
const BRACE_WIDTH = 1.02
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
/** How far the highlight goes on below a single staff. A grand staff fills its paper, so it gets no extra. */
const COLUMN_BELOW = 2
/** From the middle of a notehead to the middle of the ✕ beside it. */
const WRONG_RIGHT = 0.95

export function layOut(score: Score, frame: Frame): Layout {
  const isGrand = score.staff === 'grand'
  const staffs = staffsOf(score)
  const notes = placeOnStaffs(score).flatMap(withSigns)
  const room = roomOf(score)
  const handsPx = isGrand && score.showsHands ? frame.handsPx : 0
  const left = frame.paddingPx + handsPx
  const right = frame.widthPx - frame.paddingPx
  const heightPx = frame.heightPx - frame.paddingBottomPx

  const ink = [...notes, ...room].map(({ note, clef, sign }) => {
    const { top, bottom } = inkOf(staffStep(note.pitch, clef), sign)
    return { top: offsetOf(clef) + top, bottom: offsetOf(clef) + bottom }
  })
  const clefTop = Math.min(...staffs.map(({ clef, offset }) => offset + CLEF_INK[clef].top))
  const clefBottom = Math.max(...staffs.map(({ clef, offset }) => offset + CLEF_INK[clef].bottom))
  const bottomLine = staffs.at(-1)!.offset + BOTTOM_LINE
  const highest = Math.min(clefTop, ...ink.map(({ top }) => top))
  const lowest = Math.max(bottomLine, ...ink.map(({ bottom }) => bottom))

  const hasMarks = notes.some(({ note }) => note.mark)
  const highestNote = Math.min(...ink.map(({ top }) => top))
  const markRow = Math.min(MARK_ROW, highestNote - MARK_GAP - MARK_HEIGHT / 2)
  const above = hasMarks ? Math.min(highest, markRow - MARK_HEIGHT / 2) : highest

  // On a grand staff the names go between the staffs, where there is room already.
  const hasLabelsBelow = !isGrand && notes.some(({ note }) => note.label)
  const labelTop = Math.max(bottomLine + LABEL_GAP, lowest + LABEL_STEM_GAP)
  const labelsPx = hasLabelsBelow ? frame.labelPx : 0

  // An empty staff is as wide as one with a note.
  const columns = Math.max(notes.length, 1)
  const minNoteWidth = [...notes, ...room].some(({ sign }) => sign)
    ? MIN_NOTE_WIDTH_WITH_SIGNS
    : MIN_NOTE_WIDTH
  const braceRoom = isGrand ? BRACE_ROOM : 0
  const space = Math.min(
    frame.spacePx,
    (right - left) / (braceRoom + NOTES_LEFT + minNoteWidth * columns),
    heightPx / (Math.max(lowest, clefBottom) - above + 2 * MARGIN),
    (heightPx - labelsPx) / ((hasLabelsBelow ? labelTop : lowest) - above + 2 * MARGIN),
  )
  const below = Math.max(lowest * space, clefBottom * space, hasLabelsBelow ? labelTop * space + labelsPx : 0)
  // Centered by what is drawn, not by the lines, or a tall clef would look low.
  const top = (heightPx - below - above * space) / 2

  const staffLeft = left + braceRoom * space
  const start = staffLeft + NOTES_LEFT * space
  const noteWidth = (right - start) / columns
  const innerBarlines = notesBeforeBarlines(score).map((count) => start + count * noteWidth)
  const columnEnd = Math.max(bottomLine + (isGrand ? 0 : COLUMN_BELOW), lowest)
  const columnBottom = Math.max(top + columnEnd * space, hasLabelsBelow ? top + below : 0)
  const ends = frame.isEdgeToEdge
    ? {
        lineStart: isGrand ? staffLeft : 0,
        lineEnd: frame.widthPx,
        barlines: isGrand ? [staffLeft, ...innerBarlines] : innerBarlines,
      }
    : { lineStart: staffLeft, lineEnd: right, barlines: [staffLeft, ...innerBarlines, right] }
  const column = frame.isEdgeToEdge
    ? { top: 0, bottom: frame.heightPx }
    : {
        top: Math.max(0, top + (markRow - MARK_HEIGHT / 2 - COLUMN_PADDING) * space),
        bottom: Math.min(frame.heightPx, columnBottom + COLUMN_PADDING * space),
      }

  return {
    space,
    top,
    staffs: staffs.map(({ clef, offset }) => ({ clef, top: top + offset * space })),
    brace: isGrand ? { left, width: BRACE_WIDTH * space } : null,
    hands: handsPx
      ? staffs.map(({ clef, offset }) => ({
          name: clef === 'treble' ? 'Right' : 'Left',
          left: frame.paddingPx,
          middle: top + (offset + BOTTOM_LINE / 2) * space,
        }))
      : [],
    ...ends,
    clefLeft: staffLeft + CLEF_LEFT * space,
    notes: notes.map(({ note, clef, sign }, index) => {
      const x = start + (index + 0.5) * noteWidth
      return { note, clef, sign, x, wrong: wrongPlace(note, clef, x) }
    }),
    markRow: top + markRow * space,
    labelMiddle: top + (isGrand ? GAP_MIDDLE * space : labelTop * space + frame.labelPx / 2),
    column: {
      width: Math.min(COLUMN_WIDTH * space, noteWidth),
      top: column.top,
      height: column.bottom - column.top,
    },
  }

  function offsetOf(clef: Clef): number {
    return staffs.find((staff) => staff.clef === clef)!.offset
  }

  function wrongPlace({ playedInstead }: StaffNote, clef: Clef, x: number) {
    if (!playedInstead) return null
    const y = top + playedHeight(playedInstead, clef) * space
    // A note far from the one asked for would be outside the paper, so its ✕ stops at the edge.
    // Until then it keeps its height, even in the padding: higher up it would mark another note.
    const edge = HEAD_HALF * space
    return { x: x + WRONG_RIGHT * space, y: Math.min(Math.max(y, edge), frame.heightPx - edge) }
  }

  /**
   * A wrong note is placed on the staff of the note asked for. On a grand staff
   * one that is past the middle of the gap goes on the other staff, or its ✕
   * would land among lines where it reads as a different note.
   */
  function playedHeight(played: Pitch, clef: Clef): number {
    const heightOn = (on: Clef) => offsetOf(on) + heightOf(staffStep(played, on))
    const height = heightOn(clef)
    if (!isGrand) return height
    if (clef === 'treble') return height > GAP_MIDDLE ? heightOn('bass') : height
    return height < GAP_MIDDLE ? heightOn('treble') : height
  }
}

type NoteOnStaff = { note: StaffNote; clef: Clef }
type SignedNote = NoteOnStaff & { sign: AccidentalSign | null }

/** The staffs, and how many spaces each starts below the top of the music. */
function staffsOf({ staff }: Score): { clef: Clef; offset: number }[] {
  if (staff !== 'grand') return [{ clef: staff, offset: 0 }]
  return [
    { clef: 'treble', offset: 0 },
    { clef: 'bass', offset: BASS_TOP },
  ]
}

/** The measures, with the staff each note is on. */
function placeOnStaffs(score: Score): NoteOnStaff[][] {
  if (score.staff === 'grand') {
    return score.measures.map((measure) => measure.map((note) => ({ note, clef: note.staff })))
  }
  return score.measures.map((measure) => measure.map((note) => ({ note, clef: score.staff })))
}

/** The notes that may come, each as it looks alone in a measure. */
function roomOf({ room = [], ...score }: Score): SignedNote[] {
  const measures = room.map((note) => [note])
  return placeOnStaffs({ ...score, measures } as Score).flatMap(withSigns)
}

/** Adds the signs a measure needs. A sign on one staff doesn't reach the other. */
function withSigns(measure: NoteOnStaff[]): SignedNote[] {
  const signs = new Map<NoteOnStaff, AccidentalSign | null>()
  for (const clef of ['treble', 'bass'] as const) {
    const onStaff = measure.filter((placed) => placed.clef === clef)
    accidentalSigns(onStaff.map(({ note }) => note.pitch)).forEach((sign, i) => signs.set(onStaff[i]!, sign))
  }
  return measure.map((placed) => ({ ...placed, sign: signs.get(placed) ?? null }))
}

/** How many notes come before each barline that has measures on both sides. */
function notesBeforeBarlines({ measures }: Score): number[] {
  let count = 0
  return measures.slice(0, -1).map(({ length }) => (count += length))
}

function heightOf(step: number): number {
  return BOTTOM_LINE - step / 2
}

/** What a note covers, from the top line of its own staff. Stems of notes off the staff reach back to the middle line. */
function inkOf(step: number, sign: AccidentalSign | null): { top: number; bottom: number } {
  const y = heightOf(step)
  const middle = heightOf(MIDDLE_STEP)
  const above = sign ? SIGN_REACH[sign].above : HEAD_HALF
  const below = sign ? SIGN_REACH[sign].below : HEAD_HALF
  return step >= MIDDLE_STEP
    ? { top: y - above, bottom: Math.max(y + STEM, y + below, middle) }
    : { top: Math.min(y - STEM, y - above, middle), bottom: y + below }
}
