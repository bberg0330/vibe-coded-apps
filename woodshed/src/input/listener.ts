import { frequencyToMidi } from '../music/frequency'
import type { NoteEvent } from './noteSource'
import { createPitchDetector, levelOf, SILENCE } from './pitchDetector'
import { cancelNotes, hasOwnTone } from './ringing'

/**
 * Hears the notes played on one instrument, one at a time, even while earlier
 * strings ring on. Pure: it takes sound and the time, so tests can play it
 * recordings. The microphone runs it on the audio thread.
 *
 * Known limit: a note an octave above one still ringing is heard as the lower
 * note plucked again, because every tone it adds was already there.
 */

/** What is heard at one moment, for the tuner. */
export type PitchReading = {
  /** In hertz, or null for silence, noise or a chord. */
  frequency: number | null
  /** Loudness from 0 to 1. */
  level: number
  /** Seconds on the AudioContext's clock. */
  time: number
}

/** Seconds between readings. */
const STEP = 0.0213
/** Seconds a pitch must hold before it counts, so the scrape of a pick doesn't. */
const STEADY = 0.05
/** The same, for a pitch that changed with no pluck heard. */
const STEADY_UNPLUCKED = 0.12
/** Seconds a note can't be heard before it has stopped. */
const GONE = 0.12
/** Semitones a note may drift and still be itself. Over half, so a flat string can't flicker. */
const DRIFT = 0.65
/** Semitones from a note to its first overtones, which outlast it as the string fades. */
const OVERTONES = [0, 12, 19, 24]
/** How much louder than a moment ago means a pluck, in the whole sound and with ringing notes removed. */
const PLUCK = 1.6
const PLUCK_BENEATH = 2
/** How many readings "a moment ago" covers. */
const RECENT = 4
/** Seconds after a note starts in which getting louder is still the same pluck. */
const ATTACK = 0.15
/** Seconds after a pluck in which to settle which note it was. */
const SETTLE = 0.3
/** Seconds to go on cancelling a note, and how many at once. */
const RINGS_FOR = 3
const MAX_RINGING = 2
/** What must be left after cancelling, as a share of the whole sound, to hold another note. */
const LEFTOVER = 0.25
/** The lowest note cancelled, in hertz: this sets how much sound has to be kept. */
const LOWEST_RINGING = 38
/** The level of a firmly plucked string close to the microphone, which counts as full velocity. */
const LOUD = 0.25

type Heard = { midi: number; frequency: number }
type Ringing = { note: number; frequency: number; since: number }

export type Listener = { hear: (samples: Float32Array, time: number) => void }

export function createListener(
  deviceSampleRate: number,
  onNote: (event: NoteEvent) => void,
  onPitch: (reading: PitchReading) => void = () => {},
): Listener {
  // Half the samples are plenty for these pitches, and a quarter of the work.
  const thin = deviceSampleRate > 30_000 ? 2 : 1
  const sampleRate = deviceSampleRate / thin
  const detector = createPitchDetector(sampleRate)
  const size = detector.size + MAX_RINGING * Math.ceil(sampleRate / LOWEST_RINGING)
  const sound = new Float32Array(size)
  const latest = sound.subarray(size - detector.size)
  const leftover = new Float32Array(size)
  const latestLeftover = leftover.subarray(size - detector.size)
  const step = Math.round(sampleRate * STEP)
  const pending = new Float32Array(step)
  let pendingCount = 0
  let carried: number | null = null

  let sounding: { note: number; startedAt: number; lastHeard: number } | null = null
  let ringing: Ringing[] = []
  let candidate: { note: number; since: number } | null = null
  let settleUntil = -Infinity
  let levels: number[] = []
  let leftoverLevels: number[] = []

  /** Takes sound in pieces of any length. `time` is when the piece ended. */
  function hear(samples: Float32Array, time: number) {
    for (let i = 0; i < samples.length; i++) {
      let sample = samples[i]!
      if (thin === 2) {
        if (carried === null) {
          carried = sample
          continue
        }
        sample = (carried + sample) / 2
        carried = null
      }
      pending[pendingCount++] = sample
      if (pendingCount === step) {
        pendingCount = 0
        sound.copyWithin(0, step)
        sound.set(pending, size - step)
        read(time - (samples.length - 1 - i) / deviceSampleRate)
      }
    }
  }

  function read(time: number) {
    const level = levelOf(latest)
    const whole = pitchOf(latest)
    onPitch({ frequency: whole?.frequency ?? null, level, time })
    ringing = ringing.filter(({ note, since }) => note === sounding?.note || time - since < RINGS_FOR)

    let pitch = whole
    let plucked = true
    if (ringing.length > 0) {
      const beneath = removeRinging(ringing)
      const isLeftover = beneath > Math.max(SILENCE, LEFTOVER * level)
      const louder =
        level > PLUCK * Math.min(...levels) ||
        (isLeftover && leftoverLevels.length > 1 && beneath > PLUCK_BENEATH * Math.min(...leftoverLevels))
      levels = [...levels, level].slice(-RECENT)
      leftoverLevels = [...leftoverLevels, beneath].slice(-RECENT)
      if (louder && time > settleUntil && !(sounding && time - sounding.startedAt <= ATTACK)) {
        settleUntil = time + SETTLE
        candidate = null
      }
      plucked = time <= settleUntil
      pitch = pitchBeneath(whole, isLeftover, plucked, level)
      if (!plucked && !isPlainlyNew(pitch, whole)) pitch = null
    }

    if (pitch) {
      const note = Math.round(pitch.midi)
      if (candidate?.note !== note) candidate = { note, since: time }
      if (time - candidate.since >= (plucked ? STEADY : STEADY_UNPLUCKED)) return start(pitch, level, time)
    } else {
      candidate = null
    }
    if (!sounding) return
    if ((whole && isRingingOn(whole)) || (plucked && ringing.length > 0)) sounding.lastHeard = time
    if (time - sounding.lastHeard > GONE) stop(time)
  }

  /** The note that was just played, with the ones ringing before it taken away. */
  function pitchBeneath(
    whole: Heard | null,
    isLeftover: boolean,
    plucked: boolean,
    level: number,
  ): Heard | null {
    const choices: (Heard | null)[] = []
    if (isLeftover) choices.push(pitchOf(latestLeftover))
    // Playing a string that was already ringing: it was taken away with the rest.
    if (plucked && ringing.length > 1 && removeRinging(ringing.slice(0, 1)) > LEFTOVER * level) {
      choices.push(pitchOf(latestLeftover))
    }
    // With no pluck to explain it, only a pitch that survives the cancelling will do.
    if (plucked) choices.push(whole)
    const found = choices.find((choice) => choice && hasOwnTone(sound, choice.frequency, sampleRate))
    // Cancelling can weaken every other tone of a note, which then reads an octave low.
    if (found && whole && isSame(whole.midi, found.midi + 12)) return whole
    return found ?? null
  }

  /** With no pluck to explain it, a new pitch has to be heard both ways, and not be a string still ringing. */
  function isPlainlyNew(pitch: Heard | null, whole: Heard | null): boolean {
    if (!pitch || !whole || !isSame(pitch.midi, whole.midi) || isRingingOn(whole)) return false
    return !ringing.some(({ note }) => isSame(note, whole.midi))
  }

  function removeRinging(notes: readonly Ringing[]): number {
    leftover.set(sound)
    cancelNotes(
      leftover,
      notes.map(({ frequency }) => frequency),
      sampleRate,
    )
    return levelOf(latestLeftover)
  }

  function pitchOf(samples: Float32Array): Heard | null {
    const frequency = detector.detect(samples)
    return frequency === null ? null : { frequency, midi: frequencyToMidi(frequency) }
  }

  function isRingingOn({ midi }: Heard): boolean {
    return sounding !== null && OVERTONES.some((overtone) => isSame(midi, sounding!.note + overtone))
  }

  function start({ midi, frequency }: Heard, level: number, time: number) {
    stop(time)
    const note = Math.round(midi)
    sounding = { note, startedAt: time, lastHeard: time }
    const others = ringing.filter((other) => other.note !== note)
    ringing = [{ note, frequency, since: time }, ...others].slice(0, MAX_RINGING)
    candidate = null
    settleUntil = -Infinity
    levels = [level]
    leftoverLevels = []
    onNote({ type: 'on', midi: note, velocity: Math.min(1, level / LOUD), time, source: 'microphone' })
  }

  function stop(time: number) {
    if (!sounding) return
    onNote({ type: 'off', midi: sounding.note, velocity: 0, time, source: 'microphone' })
    sounding = null
  }

  return { hear }
}

function isSame(a: number, b: number): boolean {
  return Math.abs(a - b) < DRIFT
}
