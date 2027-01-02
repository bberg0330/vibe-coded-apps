import { frequencyToMidi } from '../music/frequency'
import type { NoteEvent } from './noteSource'
import { createPitchDetector, levelOf, SILENCE } from './pitchDetector'
import { cancelNotes, hasOwnTone } from './ringing'

/**
 * Hears the notes played on one instrument, one at a time, even while earlier
 * strings ring on. Pure: it takes sound and the time, so tests can play it
 * recordings. The microphone runs it on the audio thread.
 *
 * Known limit: a note one octave, two octaves, or an octave and a fifth above
 * one still ringing is heard as the lower note plucked again, because every tone
 * it adds was already there.
 */

/** What is heard at one moment, for the tuner. */
export type PitchReading = {
  /** Of the note sounding, in hertz, even while older ones ring. Null when none is, or only its overtones are left. */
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
/** The quietest a note can start. Louder than silence, so a string fading into the room's noise can't start again. */
const STARTS_AT = 2 * SILENCE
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
/** How many ringing notes to cancel at once. */
const MAX_RINGING = 2
/** What must be left after cancelling, as a share of the whole sound, to hold another note. */
const LEFTOVER = 0.25
/** The lowest note cancelled, in hertz: this sets how much sound has to be kept. */
const LOWEST_RINGING = 38
/** The level of a firmly plucked string close to the microphone, which counts as full velocity. */
const LOUD = 0.25

/** A pitch, its `midi` with cents after the point. Every `note` below is a whole MIDI number. */
type Heard = { midi: number; frequency: number }
type Ringing = { note: number; frequency: number }

export type Listener = { hear: (samples: Float32Array, time: number) => void }

export function createListener(
  deviceSampleRate: number,
  onNote: (event: NoteEvent) => void,
  onPitch: (reading: PitchReading) => void,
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
  /** When the whole sound last got suddenly louder. */
  let struckAt = -Infinity
  let levels: number[] = []
  let levelsBeneath: number[] = []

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
    followNotes(whole, level, time)
    onPitch({ frequency: soundingPitch(whole, level)?.frequency ?? null, level, time })
  }

  /** The pitch of the note sounding, apart from older notes still ringing. */
  function soundingPitch(whole: Heard | null, level: number): Heard | null {
    if (!sounding) return null
    const { note } = sounding
    if (whole && isSame(whole.midi, note)) return whole
    const beneath = pitchBeneathOthers(note, level)
    return beneath && isSame(beneath.midi, note) ? beneath : null
  }

  function followNotes(whole: Heard | null, level: number, time: number) {
    if (level < SILENCE) ringing = []

    let pitch = whole
    let steadyFor = STEADY
    if (ringing.length > 0) {
      const wasPlucked = noticePluck(level, time)
      pitch = wasPlucked ? pluckedPitch(whole, level) : unpluckedPitch(whole, level)
      if (!wasPlucked) steadyFor = STEADY_UNPLUCKED
    }

    if (pitch && level > STARTS_AT) {
      const note = Math.round(pitch.midi)
      if (candidate?.note !== note) candidate = { note, since: time }
      if (time - candidate.since >= steadyFor) return start(pitch, level, time)
    } else {
      candidate = null
    }
    if (isStillSounding(whole, level)) sounding!.lastHeard = time
    else if (sounding && time - sounding.lastHeard > GONE) stop(time)
  }

  /** Whether a string was plucked within the last moment, going by sudden loudness. */
  function noticePluck(level: number, time: number): boolean {
    const beneath = levelOf(withoutRinging(ringing))
    const isStruck = level > PLUCK * Math.min(...levels)
    const isLouder =
      isStruck ||
      (isEnough(beneath, level) &&
        levelsBeneath.length > 1 &&
        beneath > PLUCK_BENEATH * Math.min(...levelsBeneath))
    levels = [...levels, level].slice(-RECENT)
    levelsBeneath = [...levelsBeneath, beneath].slice(-RECENT)
    const isSamePluck = sounding !== null && time - sounding.startedAt <= ATTACK
    if (isStruck && !isSamePluck) struckAt = time
    if (isLouder && time > settleUntil && !isSamePluck) {
      settleUntil = time + SETTLE
      candidate = null
    }
    return time <= settleUntil
  }

  /** The note that was just plucked, with the ones ringing before it taken away. */
  function pluckedPitch(whole: Heard | null, level: number): Heard | null {
    const choices = [pitchWithout(ringing, level)]
    // Plucking a string that was already ringing: it was taken away with the rest.
    if (ringing.length > 1) choices.push(pitchWithout(ringing.slice(0, 1), level))
    choices.push(whole)
    const found = choices.find((choice) => choice && hasOwnTone(sound, choice.frequency, sampleRate))
    // Cancelling can weaken every other tone of a note, which then reads an octave low.
    if (found && whole && isSame(whole.midi, found.midi + 12)) return whole
    return found ?? null
  }

  /**
   * A new note with no pluck to explain it, such as a finger moved on a
   * ringing string. It has to be heard both with and without the ringing notes
   * taken away, and not come from one of them.
   */
  function unpluckedPitch(whole: Heard | null, level: number): Heard | null {
    if (!whole || ringing.some(({ note }) => comesFrom(note, whole))) return null
    const beneath = pitchWithout(ringing, level)
    return beneath && isSame(beneath.midi, whole.midi) ? whole : null
  }

  function isStillSounding(whole: Heard | null, level: number): boolean {
    if (!sounding) return false
    const { note } = sounding
    if (whole && comesFrom(note, whole)) return true
    const beneath = pitchBeneathOthers(note, level)
    return beneath !== null && comesFrom(note, beneath)
  }

  /** What is heard once every ringing note but this one is taken away, or null if there are none. */
  function pitchBeneathOthers(note: number, level: number): Heard | null {
    const others = ringing.filter((other) => other.note !== note)
    return others.length > 0 ? pitchWithout(others, level) : null
  }

  function pitchWithout(notes: readonly Ringing[], level: number): Heard | null {
    const beneath = withoutRinging(notes)
    return isEnough(levelOf(beneath), level) ? pitchOf(beneath) : null
  }

  /** The latest sound with these notes taken away. Good until the next call, which reuses the space. */
  function withoutRinging(notes: readonly Ringing[]): Float32Array {
    leftover.set(sound)
    cancelNotes(
      leftover,
      notes.map(({ frequency }) => frequency),
      sampleRate,
    )
    return latestLeftover
  }

  function pitchOf(samples: Float32Array): Heard | null {
    const frequency = detector.detect(samples)
    return frequency === null ? null : { frequency, midi: frequencyToMidi(frequency) }
  }

  function start({ midi, frequency }: Heard, level: number, time: number) {
    stop(time)
    const note = Math.round(midi)
    const wasPlucked = time - struckAt <= SETTLE || !tookOver({ note, frequency }, level)
    sounding = { note, startedAt: time, lastHeard: time }
    const others = ringing.filter((other) => other.note !== note)
    ringing = [{ note, frequency }, ...others].slice(0, MAX_RINGING)
    candidate = null
    settleUntil = -Infinity
    struckAt = -Infinity
    levels = [level]
    levelsBeneath = []
    const velocity = Math.min(1, level / LOUD)
    onNote({ type: 'on', midi: note, velocity, time, source: 'microphone', wasPlucked })
  }

  /**
   * Whether a note is the same string as the last one, sounding on at another
   * pitch, as when a finger comes off it: the last note is gone. One plucked on
   * another string leaves the last note ringing.
   */
  function tookOver(next: Ringing, level: number): boolean {
    const last = ringing[0]
    if (!last || last.note === next.note) return false
    const beneath = pitchWithout([next], level)
    return !beneath || !isSame(beneath.midi, last.note)
  }

  function stop(time: number) {
    if (!sounding) return
    onNote({ type: 'off', midi: sounding.note, velocity: 0, time, source: 'microphone' })
    sounding = null
  }

  return { hear }
}

/** Whether a pitch is this note or one of its overtones. */
function comesFrom(note: number, { midi }: Heard): boolean {
  return OVERTONES.some((overtone) => isSame(midi, note + overtone))
}

/** Whether what is left after cancelling is loud enough to hold another note. */
function isEnough(beneath: number, level: number): boolean {
  return beneath > Math.max(SILENCE, LEFTOVER * level)
}

function isSame(a: number, b: number): boolean {
  return Math.abs(a - b) < DRIFT
}
