import type { Instrument } from './instrument'

/** One recorded note. */
export type Recording = {
  midi: number
  url: string
}

type Sample = {
  sound: AudioBuffer
  /** Seconds of silence before the note. */
  start: number
  /** What makes it as loud as the others. */
  volume: number
}

/** How loud a note is over its first half second. Leaves room for a handful of notes at once before they distort. */
const LOUDNESS = 0.07
const LOUDNESS_SECONDS = 0.5
/** A quiet recording is turned up no further than this, or its hiss would be heard. */
const MAX_VOLUME = 4
/** The note has begun once the sound reaches this share of its loudest point. */
const ONSET = 0.02
/** Kept before the onset, in seconds, so that the attack isn't clipped. */
const LEAD = 0.001
/** Seconds for a released note to fall to about a third. */
const RELEASE = 0.08

/** An instrument made of recordings of some of its notes. The notes in between are the nearest one, sped up or slowed down. */
export function createSampler(context: AudioContext, recordings: readonly Recording[]): Instrument {
  const loading = new Map<Recording, Promise<void>>()
  const samples = new Map<Recording, Sample>()

  function nearest(midi: number): Recording {
    return recordings.reduce((best, next) =>
      Math.abs(next.midi - midi) < Math.abs(best.midi - midi) ? next : best,
    )
  }

  async function fetchSample(recording: Recording) {
    const response = await fetch(recording.url)
    if (!response.ok) throw new Error(`${recording.url}: ${response.status}`)
    samples.set(recording, toSample(await context.decodeAudioData(await response.arrayBuffer()), context))
  }

  function loadOnce(recording: Recording): Promise<void> {
    const started = loading.get(recording)
    if (started) return started
    const sample = fetchSample(recording)
    loading.set(recording, sample)
    // Forgotten if it fails, so that the next try fetches it again.
    sample.catch(() => loading.delete(recording))
    return sample
  }

  return {
    async load(low, high) {
      const needed = new Set<Recording>()
      for (let midi = low; midi <= high; midi++) needed.add(nearest(midi))
      await Promise.all([...needed].map(loadOnce))
    },

    play(midi) {
      const recording = nearest(midi)
      const sample = samples.get(recording)
      if (!sample) return null
      const source = context.createBufferSource()
      const volume = context.createGain()
      source.buffer = sample.sound
      source.playbackRate.value = 2 ** ((midi - recording.midi) / 12)
      volume.gain.value = sample.volume
      source.connect(volume).connect(context.destination)
      source.start(0, sample.start)
      return {
        end: context.currentTime + (sample.sound.duration - sample.start) / source.playbackRate.value,
        stop() {
          const now = context.currentTime
          volume.gain.cancelScheduledValues(now)
          volume.gain.setTargetAtTime(0, now, RELEASE)
          source.stop(now + RELEASE * 8)
        },
      }
    },
  }
}

/** Finds where the note begins, since silence before it would be heard as a slow key, and how loud it is. */
export function toSample(recorded: AudioBuffer, context: BaseAudioContext): Sample {
  const wave = louderChannel(recorded)
  const sound = context.createBuffer(1, wave.length, recorded.sampleRate)
  sound.copyToChannel(wave, 0)
  const peak = peakOf(wave)
  if (peak === 0) return { sound, start: 0, volume: 1 }
  const onset = wave.findIndex((value) => Math.abs(value) >= peak * ONSET)
  const opening = wave.subarray(onset, onset + LOUDNESS_SECONDS * recorded.sampleRate)
  const loudness = Math.sqrt(opening.reduce((sum, value) => sum + value * value, 0) / opening.length)
  return {
    sound,
    start: Math.max(0, onset / recorded.sampleRate - LEAD),
    volume: Math.min(LOUDNESS / loudness, MAX_VOLUME),
  }
}

/**
 * One of a stereo recording's two microphones. Mixed together, as a phone's
 * speaker does, some notes partly cancel out and sound half as loud as others.
 */
function louderChannel(recorded: AudioBuffer) {
  const channels = Array.from({ length: recorded.numberOfChannels }, (_, i) => recorded.getChannelData(i))
  return channels.reduce((best, next) => (peakOf(next) > peakOf(best) ? next : best))
}

function peakOf(wave: Float32Array): number {
  return wave.reduce((loudest, value) => Math.max(loudest, Math.abs(value)), 0)
}
