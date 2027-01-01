import { frequencyToMidi } from '../music/frequency'
import { openMidi, type GuitarString, type Tuning } from '../music/tuning'

/**
 * Tunes a guitar one string at a time, moving on once a string holds its note.
 * Pure: each step takes the state and what was heard, and returns the next
 * state (or the same one, when nothing changed).
 */

/** What the microphone hears at one moment. */
export type Hearing = {
  /** In hertz, or null for no clear note. */
  frequency: number | null
  /** In seconds. */
  time: number
}

export type TunerState = {
  strings: Tuning
  /** The string to pluck now, or null once every string is in tune. */
  current: GuitarString | null
  /** Numbers of the strings already tuned. */
  tuned: readonly number[]
  /** The string that just came into tune, until the next one is plucked. */
  justTuned: GuitarString | null
  /** How far the current string is from its note, in cents: negative is too low. Null until it's heard. */
  cents: number | null
  /** The last few readings, in cents. */
  recent: readonly number[]
  /** When the current string reached its note, while it stays there. */
  inTuneSince: number | null
}

/** Cents from the note that count as in tune. Few people can hear less. */
const IN_TUNE = 5
/** Cents at which a string in tune has left its note. A little more, so the verdict can't flicker. */
const OUT_OF_TUNE = 7
/** Seconds a string must stay in tune, so a peg turned past the note doesn't count. */
const HOLD = 0.5
/** Cents from the note at which it may well be another string: tightening it on our word could snap it. */
const FAR = 200
/** Cents past which it is more than "a little" out. */
const LITTLE = 50
/** Readings the middle value is taken from, so one odd reading can't move the needle. */
const SMOOTHING = 5
/** Cents a string that was just tuned can drift and still be known as that string. */
const SAME_STRING = 100

export function startTuning(strings: Tuning): TunerState {
  return { strings, current: strings[0]!, tuned: [], justTuned: null, ...UNHEARD }
}

const UNHEARD = { cents: null, recent: [], inTuneSince: null }

/** Goes to the string the learner picked, tuned or not. */
export function chooseString(state: TunerState, string: GuitarString): TunerState {
  const tuned = state.tuned.filter((number) => number !== string.number)
  return { ...state, current: string, tuned, justTuned: null, ...UNHEARD }
}

export function hear(state: TunerState, { frequency, time }: Hearing): TunerState {
  const { current, justTuned } = state
  if (!current) return state
  if (frequency === null) {
    // The needle stays where it was: a fading string says nothing new about its pitch.
    return state.recent.length === 0 ? state : { ...state, recent: [], inTuneSince: null }
  }
  // It is still ringing.
  if (justTuned && Math.abs(centsFrom(justTuned, frequency)) < SAME_STRING) return state

  const recent = [...state.recent, centsFrom(current, frequency)].slice(-SMOOTHING)
  // One or two readings could be the scrape of a pick.
  if (recent.length < SMOOTHING) return { ...state, recent }
  const cents = middle(recent)
  if (Math.abs(cents) > (state.inTuneSince === null ? IN_TUNE : OUT_OF_TUNE)) {
    return { ...state, justTuned: null, recent, cents, inTuneSince: null }
  }
  const inTuneSince = state.inTuneSince ?? time
  if (time - inTuneSince < HOLD) return { ...state, justTuned: null, recent, cents, inTuneSince }

  const tuned = [...state.tuned, current.number]
  return { ...state, tuned, current: nextString(state, tuned), justTuned: current, ...UNHEARD }
}

/** The next untuned string, going round to the start if the learner skipped some. */
function nextString({ strings, current }: TunerState, tuned: readonly number[]): GuitarString | null {
  const position = strings.indexOf(current!)
  const inOrder = [...strings.slice(position + 1), ...strings.slice(0, position)]
  return inOrder.find(({ number }) => !tuned.includes(number)) ?? null
}

export type Verdict =
  | 'waiting'
  | 'far too low'
  | 'too low'
  | 'a little low'
  | 'holding'
  | 'a little high'
  | 'too high'
  | 'far too high'
  | 'in tune'
  | 'finished'

/** What to tell the learner. `in tune` is about the string just tuned, the others about the current one. */
export function verdictOn({ current, justTuned, cents, inTuneSince }: TunerState): Verdict {
  if (!current) return 'finished'
  if (justTuned) return 'in tune'
  if (cents === null) return 'waiting'
  const isLow = cents < 0
  const distance = Math.abs(cents)
  if (inTuneSince !== null || distance <= IN_TUNE) return 'holding'
  if (distance <= LITTLE) return isLow ? 'a little low' : 'a little high'
  if (distance <= FAR) return isLow ? 'too low' : 'too high'
  return isLow ? 'far too low' : 'far too high'
}

function centsFrom(string: GuitarString, frequency: number): number {
  return (frequencyToMidi(frequency) - openMidi(string)) * 100
}

function middle(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!
}
