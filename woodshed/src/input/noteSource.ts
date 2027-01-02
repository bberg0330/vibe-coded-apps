/** A note starting or stopping. Every instrument sends these, and grading reads nothing else. */
export type NoteEvent = {
  type: 'on' | 'off'
  /** The sounding note, as a whole MIDI number. */
  midi: number
  /** How hard it was played, from 0 to 1. */
  velocity: number
  /** Seconds on the AudioContext's clock. */
  time: number
  source: 'microphone' | 'screen' | 'computer keyboard'
  /**
   * False if the last note turned into this one with no pluck heard, as when a finger comes off a ringing string. A
   * pluck much softer than the last one can sound the same. Only the microphone says it.
   */
  wasPlucked?: boolean
}

/** Anything that can play notes into the app. */
export type NoteSource = {
  /** Calls `listener` for every note, until the returned function is called. */
  onNote: (listener: (event: NoteEvent) => void) => () => void
  close: () => void
}
