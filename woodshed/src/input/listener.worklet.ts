/**
 * Runs the listener on the audio thread, where a busy page can't make it miss
 * sound. Sends a message for each note and each pitch reading. The sound
 * itself never leaves this file.
 */
import { createListener, type PitchReading } from './listener'
import type { NoteEvent } from './noteSource'

export type ListenerMessage = { note: NoteEvent } | { pitch: PitchReading }

// The audio thread has its own globals, which TypeScript's DOM types leave out.
declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

class ListenerProcessor extends AudioWorkletProcessor {
  private listener = createListener(
    sampleRate,
    (note) => this.send({ note }),
    (pitch) => this.send({ pitch }),
  )

  private isOpen = true

  constructor() {
    super()
    // Any message means the microphone was closed.
    this.port.onmessage = () => (this.isOpen = false)
  }

  process([input]: Float32Array[][]): boolean {
    const samples = input?.[0]
    if (samples) this.listener.hear(samples, currentTime + samples.length / sampleRate)
    return this.isOpen
  }

  private send(message: ListenerMessage) {
    this.port.postMessage(message)
  }
}

registerProcessor('listener', ListenerProcessor)
