import { midiToFrequency } from '../music/frequency'

/** Seconds a pluck rings for. */
const RING = 2.5
/** Loudness of the first overtones, from the string's own tone up. They carry a low string through a phone's speaker. */
const OVERTONES = [1, 0.7, 0.5, 0.4, 0.25, 0.2, 0.12, 0.1, 0.06, 0.05]

export type Pluck = {
  /** When it ends by itself, on the context's clock. */
  end: number
  stop: () => void
}

/** Plays one plucked string, exactly in tune. Simple, until the real recordings replace it. */
export function playPluck(context: AudioContext, midi: number): Pluck {
  const start = context.currentTime
  const end = start + RING
  const frequency = midiToFrequency(midi)

  const string = context.createOscillator()
  string.setPeriodicWave(context.createPeriodicWave([0, ...OVERTONES.map(() => 0)], [0, ...OVERTONES]))
  string.frequency.value = frequency

  // A real string is bright when plucked and mellows as it rings.
  const mellow = context.createBiquadFilter()
  mellow.frequency.setValueAtTime(frequency * 12, start)
  mellow.frequency.exponentialRampToValueAtTime(frequency * 3, end)

  const volume = context.createGain()
  volume.gain.setValueAtTime(0.0001, start)
  volume.gain.exponentialRampToValueAtTime(0.6, start + 0.008)
  volume.gain.exponentialRampToValueAtTime(0.001, end)

  string.connect(mellow).connect(volume).connect(context.destination)
  string.start(start)
  string.stop(end)
  return {
    end,
    stop() {
      const now = context.currentTime
      // A short fade: cutting it dead would click.
      volume.gain.cancelScheduledValues(now)
      volume.gain.setTargetAtTime(0, now, 0.02)
      string.stop(now + 0.1)
    },
  }
}
