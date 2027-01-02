import type { InstrumentKind } from '../music/instrument'
import type { Card } from './cards'
import { gradeNote, type Grade } from './grading'

/**
 * A sight-reading drill with no timer. It asks for one note at a time and waits
 * until that note is played right, however many tries it takes.
 */
export type Drill = {
  cards: readonly Card[]
  /** Which card is asked for. Past the last one, the drill is finished. */
  position: number
  /** Whether each note played right so far was right the first time. */
  firstTries: readonly boolean[]
  /** What was last played for this note, or null before the first try. */
  heard: Grade | null
  /** The same wrong note came twice running, so it may be a string still ringing. */
  isRepeat: boolean
  /** This note was played wrong, or its place was shown. */
  isMissed: boolean
  /** Its place on the instrument is being shown. */
  showsWhere: boolean
  /** Nothing was played since its place was shown. */
  isJustShown: boolean
  /** The last note played, even for the card before. */
  lastMidi: number | null
}

/** A note to grade, as a sounding MIDI number. `wasPlucked` is as in a `NoteEvent`. */
type Played = { midi: number; wasPlucked?: boolean }

const UNPLAYED = { heard: null, isRepeat: false, isMissed: false, showsWhere: false, isJustShown: false }

export function startDrill(cards: readonly Card[]): Drill {
  return { cards, position: 0, firstTries: [], ...UNPLAYED, lastMidi: null }
}

export function isFinished({ cards, position }: Drill): boolean {
  return position >= cards.length
}

/** The note asked for was just played right, and stays marked until `moveOn`. */
export function isJustRight({ firstTries, position }: Drill): boolean {
  return firstTries.length > position
}

/** Asks for the next note. */
export function moveOn(drill: Drill): Drill {
  return isJustRight(drill) ? { ...drill, position: drill.position + 1, ...UNPLAYED } : drill
}

/**
 * Grades a note. While the last one is still marked right, only the right note
 * for the next card counts: a quick learner doesn't have to wait, and a string
 * brushed by accident isn't a miss.
 */
export function play(drill: Drill, instrument: InstrumentKind, { midi, wasPlucked = true }: Played): Drill {
  const asked = moveOn(drill)
  const card = asked.cards[asked.position]
  if (!card) return drill
  // A finger that comes off a ringing string leaves a lower note that nobody meant to play.
  if (!wasPlucked && drill.lastMidi !== null && midi < drill.lastMidi) return drill
  const grade = gradeNote(card.pitch, instrument, midi)
  const isRight = grade.outcome === 'right'
  if (isJustRight(drill) && !isRight) return { ...drill, lastMidi: midi }
  return {
    ...asked,
    firstTries: isRight ? [...asked.firstTries, !asked.isMissed] : asked.firstTries,
    heard: grade,
    isRepeat: asked.heard !== null && midi === asked.lastMidi,
    isMissed: asked.isMissed || !isRight,
    isJustShown: false,
    lastMidi: midi,
  }
}

/** Shows where the note is played. That counts as a miss, so the note comes back more often. */
export function showWhere(drill: Drill): Drill {
  if (isJustRight(drill)) return drill
  return { ...drill, showsWhere: true, isJustShown: true, isMissed: true }
}

export function hideWhere(drill: Drill): Drill {
  return { ...drill, showsWhere: false, isJustShown: false }
}

/** Clears what was played for this note, for an instrument it wasn't played on. It still counts as a miss. */
export function forgetHeard(drill: Drill): Drill {
  return isJustRight(drill) ? drill : { ...drill, heard: null, isRepeat: false }
}

/** How many notes in a row were right the first time, up to now. */
export function streak({ firstTries }: Drill): number {
  return firstTries.length - 1 - firstTries.lastIndexOf(false)
}

/** The cards that weren't right the first time, each once, in the order they came. */
export function missedCards({ cards, firstTries }: Drill): Card[] {
  return [...new Set(cards.filter((_, index) => firstTries[index] === false))]
}
