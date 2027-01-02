import type { FeedbackState } from '../components/Feedback'
import { isJustRight, missedCards, streak, type Drill } from '../engine/drill'
import { easiestPlace, fretName, type FretPlace } from '../music/fretboard'
import { wherePianoKey, type PianoKeyPlace } from '../music/keyboard'
import { spokenList, spokenName, toMidi, type Pitch } from '../music/pitch'
import { ordinal, STANDARD_TUNING, stringOrdinal, type GuitarString } from '../music/tuning'

type Words = {
  state: FeedbackState
  headline: string
  detail: string
}

/** Where a note is played. */
type Where = {
  /** A sentence. */
  find: string
  /** Goes after "You want E: ". */
  place: string
  /** Goes after "You want the higher one, ". */
  octavePlace: string
}

/**
 * What the drill says about the note just played, and what to do next. `keys`
 * are the on-screen piano's, if that is being played and not the guitar.
 */
export function drillWords(drill: Drill, keys: readonly PianoKeyPlace[] | null = null): Words {
  const { cards, position, heard, isRepeat, showsWhere, isJustShown } = drill
  const asked = cards[position]!.pitch
  const name = spokenName(asked)
  const where = keys ? whereOnPiano(asked, keys) : whereOnGuitar(asked)
  const waiting = keys ? 'ready' : 'listening'

  if (isJustRight(drill)) {
    const inARow = streak(drill)
    const next = position + 1 < cards.length ? 'On to the next one.' : 'That was the last one.'
    return {
      state: 'right',
      headline: `Yes, that’s ${name}`,
      detail: inARow > 1 ? `${inARow} in a row.` : next,
    }
  }
  if (showsWhere && (isJustShown || !heard)) {
    return { state: waiting, headline: `Find ${name} here`, detail: where.find }
  }
  if (!heard) {
    return { state: waiting, headline: 'Play the marked note', detail: 'Take your time. I’ll wait.' }
  }
  if (heard.outcome === 'octave') {
    const [was, want] = heard.played.octave < asked.octave ? ['lower', 'higher'] : ['higher', 'lower']
    // A piano key stops sounding by itself.
    return isRepeat && !keys
      ? {
          state: 'wrong',
          headline: `I still hear the ${was} ${name}`,
          detail: 'Rest your hand on the strings to quiet them. Then try again.',
        }
      : {
          state: 'wrong',
          headline: `That was a ${was} ${name}`,
          detail: `You want the ${want} one, ${where.octavePlace}.`,
        }
  }
  return {
    state: 'wrong',
    headline: `That was ${spokenName(heard.played)}`,
    detail: `You want ${name}: ${where.place}.`,
  }
}

/** A drill on the piano in one short line, without where the key is. Null while there is nothing to say. */
export function pianoLine(drill: Drill, keys: readonly PianoKeyPlace[]): string | null {
  const { cards, position, heard, showsWhere } = drill
  if (!heard && !showsWhere) return null
  const { state, headline } = drillWords(drill, keys)
  if (state !== 'wrong' || !heard) return headline
  const asked = cards[position]!.pitch
  if (heard.outcome !== 'octave') return `${headline}. You want ${spokenName(asked)}.`
  return `${headline}. Go ${heard.played.octave < asked.octave ? 'higher' : 'lower'}.`
}

function whereOnGuitar(pitch: Pitch): Where {
  const place = easiestPlace(pitch, STANDARD_TUNING)!
  const string = stringName(place.string)
  return {
    find: howToPlay(place),
    place: `the ${string}, ${fretName(place)}`,
    octavePlace: `on the ${string}`,
  }
}

function whereOnPiano(pitch: Pitch, keys: readonly PianoKeyPlace[]): Where {
  const place = wherePianoKey(toMidi(pitch), keys)
  return { find: `It’s ${place}.`, place, octavePlace: place }
}

function howToPlay({ string, fret }: FretPlace): string {
  const name = stringName(string)
  if (fret === 0) return `Pluck the ${name}. No fingers down.`
  return `${name[0]!.toUpperCase()}${name.slice(1)}: press just left of the ${ordinal(fret)} fret (metal bar).`
}

function stringName(string: GuitarString): string {
  if (string.number === 1) return 'thinnest string'
  return string.number === 6 ? 'thickest string' : `${stringOrdinal(string)} string`
}

/** How the drill went. Promises nothing about the next one if this one couldn't be saved. */
export function resultWords(drill: Drill, hasUnsaved: boolean): string {
  const firstTries = drill.firstTries.filter(Boolean).length
  const missed = missedCards(drill).map(({ pitch }) => pitch)
  const score =
    missed.length === 0
      ? 'Every one was right the first time.'
      : `${firstTries || 'None'} ${firstTries === 1 ? 'was' : 'were'} right the first time.`
  if (hasUnsaved) {
    return `${score} This device couldn’t save your answers, so the next drill won’t know about them.`
  }
  if (missed.length === 0) return `${score} Coming back tomorrow helps them stick.`
  const they = missed.length === 1 ? 'it' : 'they'
  return `${score} ${spokenList(missed)} needed another look, so ${they}’ll come up more often next time.`
}

/** The notes to go over after a drill: the missed ones, or all of them if none were. */
export function notesToReview(drill: Drill, deck: readonly { pitch: Pitch }[]): Pitch[] {
  const missed = missedCards(drill)
  return deck
    .filter((card) => missed.length === 0 || missed.some(({ pitch }) => pitch === card.pitch))
    .map(({ pitch }) => pitch)
}
