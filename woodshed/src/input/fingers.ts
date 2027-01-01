import type { NoteEvent, NoteSource } from './noteSource'

/** A pointer on the screen, or a key of the computer's keyboard, that can hold down one piano key. */
export type Finger = number | string

/** Plays the on-screen piano: turns fingers that press, slide and lift into notes. */
export type Fingers = NoteSource & {
  /** Puts a finger on a key. One that was on another key slides off it. */
  press: (finger: Finger, midi: number, source: NoteEvent['source']) => void
  lift: (finger: Finger) => void
  /** For when the browser stops saying which are down. */
  liftAll: () => void
}

/** `now` reads the AudioContext's clock. */
export function createFingers(now: () => number): Fingers {
  const held = new Map<Finger, { midi: number; source: NoteEvent['source'] }>()
  const listeners = new Set<(event: NoteEvent) => void>()

  const isHeld = (midi: number) => [...held.values()].some((key) => key.midi === midi)

  function send(type: NoteEvent['type'], midi: number, source: NoteEvent['source']) {
    const event = { type, midi, velocity: type === 'on' ? 1 : 0, time: now(), source }
    listeners.forEach((listener) => listener(event))
  }

  function lift(finger: Finger) {
    const key = held.get(finger)
    if (!key) return
    held.delete(finger)
    // Another finger may still be holding it down.
    if (!isHeld(key.midi)) send('off', key.midi, key.source)
  }

  function liftAll() {
    for (const finger of [...held.keys()]) lift(finger)
  }

  return {
    press(finger, midi, source) {
      if (held.get(finger)?.midi === midi) return
      lift(finger)
      const isDown = isHeld(midi)
      held.set(finger, { midi, source })
      if (!isDown) send('on', midi, source)
    },
    lift,
    liftAll,
    onNote(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: liftAll,
  }
}
