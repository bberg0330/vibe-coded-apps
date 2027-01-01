import type { NoteEvent } from './noteSource'

/** What the microphone hears at one moment, about 47 times a second. */
export type PitchReading = {
  /** The pitch as a MIDI number with cents, or null when no single note is clear. */
  midi: number | null
  /** Loudness from 0 to 1. */
  level: number
  /** Seconds on the AudioContext's clock. */
  time: number
}

/** Seconds a pitch must hold before it counts, so the scrape of a pick doesn't. */
const STEADY = 0.05
/** Seconds without the note before it has stopped. */
const GONE = 0.12
/** Semitones a sounding note may drift before it is another note. Over half, so a flat string can't flicker. */
const DRIFT = 0.65
/**
 * Semitones from a note to its first overtones. As a string fades its overtones
 * outlast it, so hearing one without a new pluck is still the same note.
 */
const OVERTONES = [0, 12, 19, 24]
/** How much louder than a moment ago means the same string was plucked again. */
const PLUCK = 1.6
/** Seconds after a note starts in which getting louder is still the same pluck. */
const ATTACK = 0.15
/** How many readings "a moment ago" covers. */
const RECENT = 4
/** The level of a firmly plucked string close to the microphone, which counts as full velocity. */
const LOUD = 0.25

/** Turns a stream of pitch readings into notes starting and stopping. */
export function createNoteTracker(emit: (event: NoteEvent) => void) {
  let sounding: { midi: number; startedAt: number; lastHeard: number } | null = null
  let candidate: { midi: number; since: number } | null = null
  let recentLevels: number[] = []

  function stop(time: number) {
    if (!sounding) return
    emit({ type: 'off', midi: sounding.midi, velocity: 0, time, source: 'microphone' })
    sounding = null
  }

  return function read({ midi, level, time }: PitchReading) {
    const pluckedAgain =
      sounding !== null && time - sounding.startedAt > ATTACK && level > PLUCK * Math.min(...recentLevels)
    recentLevels = [...recentLevels, level].slice(-RECENT)
    if (pluckedAgain) {
      stop(time)
      candidate = null
      recentLevels = [level]
    }

    if (sounding && midi !== null && isStill(sounding.midi, midi)) {
      sounding.lastHeard = time
      candidate = null
      return
    }
    if (sounding && time - sounding.lastHeard > GONE) stop(time)
    if (midi === null) {
      candidate = null
      return
    }

    const nearest = Math.round(midi)
    if (candidate?.midi !== nearest) candidate = { midi: nearest, since: time }
    if (time - candidate.since < STEADY) return
    stop(time)
    sounding = { midi: nearest, startedAt: time, lastHeard: time }
    candidate = null
    emit({ type: 'on', midi: nearest, velocity: Math.min(1, level / LOUD), time, source: 'microphone' })
  }
}

function isStill(sounding: number, heard: number): boolean {
  return OVERTONES.some((overtone) => Math.abs(heard - sounding - overtone) < DRIFT)
}
