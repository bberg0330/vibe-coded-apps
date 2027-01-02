import { isJustRight, missedCards, streak, type Drill } from '../engine/drill'
import { easiestPlace, type FretPlace } from '../music/fretboard'
import { spokenList, spokenName, type Pitch } from '../music/pitch'
import { ordinal, STANDARD_TUNING, stringOrdinal, type GuitarString } from '../music/tuning'

type Words = { state: 'listening' | 'right' | 'wrong'; headline: string; detail: string }

/** What the drill says about the note just played, and what to do next. */
export function drillWords(drill: Drill): Words {
  const { cards, position, heard, isRepeat, showsWhere, isJustShown } = drill
  const asked = cards[position]!.pitch
  const name = spokenName(asked)
  const place = easiestPlace(asked, STANDARD_TUNING)!

  if (isJustRight(drill)) {
    const inARow = streak(drill)
    return {
      state: 'right',
      headline: `Yes, that’s ${name}`,
      detail:
        inARow > 1
          ? `${inARow} in a row.`
          : position + 1 < cards.length
            ? 'On to the next one.'
            : 'That was the last one.',
    }
  }
  if (showsWhere && (isJustShown || !heard)) {
    return { state: 'listening', headline: `Find ${name} here`, detail: howToPlay(place) }
  }
  if (!heard) {
    return { state: 'listening', headline: 'Play the marked note', detail: 'Take your time. I’ll wait.' }
  }
  if (heard.outcome === 'octave') {
    const [was, want] = heard.played.octave < asked.octave ? ['lower', 'higher'] : ['higher', 'lower']
    return isRepeat
      ? {
          state: 'wrong',
          headline: `I still hear the ${was} ${name}`,
          detail: 'Rest your hand on the strings to quiet them. Then try again.',
        }
      : {
          state: 'wrong',
          headline: `That was a ${was} ${name}`,
          detail: `You want the ${want} one, on the ${stringName(place.string)}.`,
        }
  }
  const finger = place.fret === 0 ? 'no fingers down' : `${ordinal(place.fret)} fret`
  return {
    state: 'wrong',
    headline: `That was ${spokenName(heard.played)}`,
    detail: `You want ${name}: the ${stringName(place.string)}, ${finger}.`,
  }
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
      ? 'Every one was right first time.'
      : `${firstTries || 'None'} ${firstTries === 1 ? 'was' : 'were'} right first time.`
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
