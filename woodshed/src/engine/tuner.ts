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
  /** The string that just came into tune, until the next one is heard. */
  justTuned: GuitarString | null
  /** Whether a string was plucked since this one's turn began. Until then, what is heard is an older one ringing. */
  isPlucked: boolean
  /** How far the current string is from its note, in cents: negative is too low. Null until it's heard. */
  cents: number | null
  /** 0 is a little out, 1 more than that, and 2 so far out that it may be another string. */
  distance: 0 | 1 | 2
  /** The last few readings, in cents. */
  recent: readonly number[]
  /** When the current string was last heard. */
  lastHeard: number
  /** When the current string reached its note, while it stays there. */
  inTuneSince: number | null
}

/** Cents from the note that count as in tune. Few people can hear less. */
const IN_TUNE = 5
/** Cents at which a string in tune has left its note. A little more, so the verdict can't flicker. */
const OUT_OF_TUNE = 7
/** Seconds a string must stay in tune, so a peg turned past the note doesn't count. */
const HOLD = 0.5
/** Seconds without a clear note before the string has stopped. Shorter gaps are only a wobble. */
const STOPPED = 0.25
/** Cents past which a string is more than a little out, and then so far out that it may be another string. */
const FURTHER = [50, 200] as const
/** Cents past one of those limits before the verdict changes, so it can't flicker there. */
const MARGIN = 5
/**
 * Cents from a string down to one that rings with the same overtones. The
 * listener hears a string plucked over such a one as the lower string again.
 */
const DROWNED_OUT = [-1200, -1902, -2400]
const NEAR = 100
/** Readings the middle value is taken from, so one odd reading can't move the needle. */
const SMOOTHING = 5
/** Cents from its note at which the string just tuned is still itself, plucked once more, and not the next one. */
const SAME_STRING = 20

export function startTuning(strings: Tuning): TunerState {
  return { strings, current: strings[0]!, tuned: [], justTuned: null, ...UNHEARD }
}

const UNHEARD = {
  isPlucked: false,
  cents: null,
  distance: 0,
  recent: [],
  lastHeard: -Infinity,
  inTuneSince: null,
} as const

/** Goes to the string the learner picked, tuned or not. */
export function chooseString(state: TunerState, string: GuitarString): TunerState {
  const tuned = state.tuned.filter((number) => number !== string.number)
  return { ...startOver(state), current: string, tuned }
}

/** Waits for the current string to be plucked afresh. */
export function startOver(state: TunerState): TunerState {
  return { ...state, justTuned: null, ...UNHEARD }
}

/** A string was plucked, whichever it was. */
export function pluck(state: TunerState): TunerState {
  return state.current ? { ...state, isPlucked: true } : state
}

export function hear(state: TunerState, { frequency, time }: Hearing): TunerState {
  const { current, justTuned } = state
  if (!current || !state.isPlucked) return state
  if (frequency === null) {
    // The needle stays where it was: a string that stopped says nothing new about its pitch.
    const isOver = time - state.lastHeard > STOPPED && state.recent.length > 0
    return isOver ? { ...state, recent: [], inTuneSince: null } : state
  }

  if (justTuned && Math.abs(centsFrom(justTuned, frequency)) < SAME_STRING) return state

  const recent = [...state.recent, centsFrom(current, frequency)].slice(-SMOOTHING)
  // Too few to tell a string from the scrape of a pick.
  if (recent.length < SMOOTHING) return { ...state, recent, lastHeard: time }
  const cents = middle(recent)
  const isInTune = Math.abs(cents) <= (state.inTuneSince === null ? IN_TUNE : OUT_OF_TUNE)
  const inTuneSince = isInTune ? (state.inTuneSince ?? time) : null
  if (inTuneSince === null || time - inTuneSince < HOLD) {
    const distance = distanceOf(cents, state.distance)
    return { ...state, justTuned: null, recent, lastHeard: time, cents, distance, inTuneSince }
  }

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
  | 'drowned out'
  | 'far too low'
  | 'too low'
  | 'a little low'
  | 'holding'
  | 'stopped too soon'
  | 'a little high'
  | 'too high'
  | 'far too high'
  | 'in tune'
  | 'finished'

/** What to tell the learner. `in tune` is about the string just tuned, the others about the current one. */
export function verdictOn(state: TunerState): Verdict {
  const { current, justTuned, cents, distance, inTuneSince } = state
  if (!current) return 'finished'
  if (justTuned) return 'in tune'
  if (cents === null) return 'waiting'
  if (inTuneSince !== null) return 'holding'
  if (Math.abs(cents) <= IN_TUNE) return 'stopped too soon'
  if (DROWNED_OUT.some((below) => Math.abs(cents - below) < NEAR)) return 'drowned out'
  return cents < 0
    ? (['a little low', 'too low', 'far too low'] as const)[distance]
    : (['a little high', 'too high', 'far too high'] as const)[distance]
}

/** Changes `was` only once the string is clearly past the limit between two distances. */
function distanceOf(cents: number, was: TunerState['distance']): TunerState['distance'] {
  const [little, far] = FURTHER.map((limit, index) => limit + (was > index ? -MARGIN : MARGIN))
  const out = Math.abs(cents)
  return out > far! ? 2 : out > little! ? 1 : 0
}

function centsFrom(string: GuitarString, frequency: number): number {
  return (frequencyToMidi(frequency) - openMidi(string)) * 100
}

function middle(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!
}
