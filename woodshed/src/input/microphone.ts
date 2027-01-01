import type { PitchReading } from './listener'
import type { ListenerMessage } from './listener.worklet'
import listenerUrl from './listener.worklet.ts?worker&url'
import type { NoteEvent, NoteSource } from './noteSource'

export type Microphone = NoteSource & {
  /** Calls `listener` about 47 times a second with what is heard, until the returned function is called. */
  onPitch: (listener: (reading: PitchReading) => void) => () => void
  /** Calls `listener` if the microphone goes away by itself: unplugged, or taken back by the browser. */
  onLost: (listener: () => void) => () => void
}

/** Why the microphone can't be used: refused, not there or busy, or not possible in this browser or page. */
export type MicrophoneProblem = 'blocked' | 'missing' | 'unsupported'

export class MicrophoneError extends Error {
  constructor(
    readonly problem: MicrophoneProblem,
    cause?: unknown,
  ) {
    super(`Microphone ${problem}`, { cause })
  }
}

/**
 * Asks for the microphone and starts listening. Call it from a tap, with an
 * AudioContext: browsers keep both asleep otherwise. Throws a MicrophoneError.
 */
export async function openMicrophone(context: AudioContext): Promise<Microphone> {
  // Both are missing on a page that isn't served over HTTPS or from localhost.
  if (!navigator.mediaDevices?.getUserMedia || !context.audioWorklet) throw new MicrophoneError('unsupported')
  // Resumed before anything is awaited, while the tap still counts. If it
  // can't be, the steps in `listenTo` fail too, and report it.
  context.resume().catch(() => {})
  const stream = await askForMicrophone()
  try {
    return await listenTo(stream, context)
  } catch (error) {
    stopStream(stream)
    throw new MicrophoneError('unsupported', error)
  }
}

async function listenTo(stream: MediaStream, context: AudioContext): Promise<Microphone> {
  await context.audioWorklet.addModule(listenerUrl)
  const microphone = context.createMediaStreamSource(stream)
  const worklet = new AudioWorkletNode(context, 'listener')
  microphone.connect(worklet)
  // It outputs silence. Some browsers only run a node that leads to the speakers.
  worklet.connect(context.destination)

  const noteListeners = new Set<(event: NoteEvent) => void>()
  const pitchListeners = new Set<(reading: PitchReading) => void>()
  const lostListeners = new Set<() => void>()
  // Not sent when we stop the tracks ourselves.
  stream.getTracks().forEach((track) => {
    track.addEventListener('ended', () => lostListeners.forEach((listener) => listener()))
  })
  let sounding: NoteEvent | null = null
  const sendNote = (note: NoteEvent) => {
    sounding = note.type === 'on' ? note : null
    noteListeners.forEach((listener) => listener(note))
  }
  worklet.port.onmessage = ({ data }: MessageEvent<ListenerMessage>) => {
    if ('note' in data) sendNote(data.note)
    else pitchListeners.forEach((listener) => listener(data.pitch))
  }

  return {
    onNote: (listener) => subscribe(noteListeners, listener),
    onPitch: (listener) => subscribe(pitchListeners, listener),
    onLost: (listener) => subscribe(lostListeners, listener),
    close() {
      if (sounding) sendNote({ ...sounding, type: 'off', velocity: 0, time: context.currentTime })
      worklet.port.onmessage = null
      worklet.port.postMessage('close')
      microphone.disconnect()
      worklet.disconnect()
      stopStream(stream)
    },
  }
}

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop())
}

async function askForMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      // Made for speech: they bend and mute a ringing string.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicrophoneError('blocked', error)
    throw new MicrophoneError('missing', error)
  }
}

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
