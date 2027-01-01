import type { Instrument } from './instrument'

/** One recorded note. */
export type Recording = {
  midi: number
  url: string
}

type Sample = {
  buffer: AudioBuffer
  /** Where in the buffer to start, in seconds, so that the note is heard at once. */
  start: number
  /** What makes it as loud as the others. */
  gain: number
}

/** How loud a note is over its first half second, unless told otherwise. Leaves room for a handful of notes at once before they distort. */
const LOUDNESS = 0.07
const LOUDNESS_SECONDS = 0.5
/** A quiet recording is turned up no further than this, or its hiss would be heard. */
const MAX_GAIN = 4
/** The note has begun once the sound reaches this share of its loudest point. */
const ONSET = 0.02
/** Kept before the onset, in seconds, so that the attack isn't clipped. */
const LEAD = 0.001
/** Seconds for a released note to fall to about a third. */
const RELEASE = 0.08

/** An instrument made of recordings of some of its notes. The notes in between are the nearest one, sped up or slowed down. */
export function createSampler(
  context: AudioContext,
  recordings: readonly Recording[],
  loudness = LOUDNESS,
): Instrument {
  const loading = new Map<Recording, Promise<void>>()
  const samples = new Map<Recording, Sample>()

  function nearest(midi: number): Recording {
    return recordings.reduce((best, next) =>
      Math.abs(next.midi - midi) < Math.abs(best.midi - midi) ? next : best,
    )
  }

  async function loadSample(recording: Recording) {
    const response = await fetch(recording.url)
    if (!response.ok) throw new Error(`${recording.url}: ${response.status}`)
    samples.set(
      recording,
      toSample(await context.decodeAudioData(await response.arrayBuffer()), context, loudness),
    )
  }

  function loadOnce(recording: Recording): Promise<void> {
    const started = loading.get(recording)
    if (started) return started
    const loaded = loadSample(recording)
    loading.set(recording, loaded)
    // Forgotten if it fails, so that the next try fetches it again.
    loaded.catch(() => loading.delete(recording))
    return loaded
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
      source.buffer = sample.buffer
      source.playbackRate.value = 2 ** ((midi - recording.midi) / 12)
      volume.gain.value = sample.gain
      source.connect(volume).connect(context.destination)
      source.start(0, sample.start)
      return {
        end: context.currentTime + (sample.buffer.duration - sample.start) / source.playbackRate.value,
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

/**
 * Gets a recording ready to play: finds where the note begins, since silence
 * before it would be heard as a slow key, and how loud it is. Keeps only the
 * louder of a stereo recording's two microphones: mixed together, as a phone's
 * speaker does, some notes partly cancel out and sound half as loud as others.
 */
export function toSample(recorded: AudioBuffer, context: BaseAudioContext, wantedLoudness: number): Sample {
  const { wave, onset, loudness } = Array.from({ length: recorded.numberOfChannels }, (_, index) =>
    measure(recorded.getChannelData(index), recorded.sampleRate),
  ).reduce((best, next) => (next.loudness > best.loudness ? next : best))
  const buffer = context.createBuffer(1, wave.length, recorded.sampleRate)
  buffer.copyToChannel(wave, 0)
  return {
    buffer,
    start: Math.max(0, onset / recorded.sampleRate - LEAD),
    gain: loudness > 0 ? Math.min(wantedLoudness / loudness, MAX_GAIN) : 1,
  }
}

/** Where the note begins, counted in samples, and how loud it is from there. */
function measure(wave: Float32Array<ArrayBuffer>, sampleRate: number) {
  const peak = wave.reduce((loudest, value) => Math.max(loudest, Math.abs(value)), 0)
  const onset = wave.findIndex((value) => Math.abs(value) >= peak * ONSET)
  const opening = wave.subarray(onset, onset + LOUDNESS_SECONDS * sampleRate)
  const loudness = Math.sqrt(opening.reduce((sum, value) => sum + value * value, 0) / opening.length)
  return { wave, onset, loudness }
}
