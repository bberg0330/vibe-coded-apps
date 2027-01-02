import { createSampler, toSample } from './sampler'

const RATE = 1000

/** A buffer with silence, then a steady note. Its left channel is fainter, but opens with a click that peaks higher. */
function recorded({ silence = 0, volume = 0.5, seconds = 2 }) {
  const begin = silence * RATE
  const channel = (loudness: number, click: number) =>
    Float32Array.from({ length: seconds * RATE }, (_, i) =>
      i < begin ? 0 : i === begin ? click : i % 2 ? loudness : -loudness,
    )
  const channels = [channel(volume / 5, volume * 1.5), channel(volume, volume)]
  return {
    sampleRate: RATE,
    duration: seconds,
    numberOfChannels: 2,
    getChannelData: (index: number) => channels[index],
  } as unknown as AudioBuffer
}

const createBuffer = (_channels: number, length: number, rate: number) => ({
  duration: length / rate,
  copyToChannel: vi.fn(),
})

function setUp(loudness?: number) {
  const sources: ReturnType<typeof newSource>[] = []
  const newSource = () => ({
    buffer: null,
    playbackRate: { value: 1 },
    connect: (next: unknown) => next,
    start: vi.fn(),
    stop: vi.fn(),
  })
  const gain = { value: 1, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() }
  const context = {
    currentTime: 10,
    destination: {},
    decodeAudioData: vi.fn(async () => recorded({ silence: 0.1 })),
    createBufferSource: () => {
      sources.push(newSource())
      return sources.at(-1)
    },
    createBuffer,
    createGain: () => ({ gain, connect: (next: unknown) => next }),
  } as unknown as AudioContext
  const fetched = vi.fn(async (_url: string) => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }))
  vi.stubGlobal('fetch', fetched)
  const recordings = [
    { midi: 60, url: 'C4' },
    { midi: 63, url: 'Ds4' },
    { midi: 66, url: 'Fs4' },
  ]
  const sampler = createSampler(context, recordings, loudness)
  return { sampler, sources, gain, fetched }
}

afterEach(() => vi.unstubAllGlobals())

test('loads only the recordings that the notes need, once each', async () => {
  const { sampler, fetched } = setUp()
  await sampler.load(60, 62)
  await sampler.load(59, 64)
  expect(fetched.mock.calls.flat()).toEqual(['C4', 'Ds4'])
})

test('a note in between is the nearest recording at another speed', async () => {
  const { sampler, sources } = setUp()
  await sampler.load(60, 64)
  sampler.play(63)
  sampler.play(64)
  sampler.play(62)
  expect(sources.map(({ playbackRate }) => playbackRate.value)).toEqual([
    1,
    expect.closeTo(1.0595, 4),
    expect.closeTo(0.9439, 4),
  ])
})

test('a note starts at its onset and fades once let go', async () => {
  const { sampler, sources, gain } = setUp()
  await sampler.load(60, 60)
  const sound = sampler.play(60)!
  expect(sources[0]!.start).toHaveBeenCalledWith(0, expect.closeTo(0.1, 2))
  expect(sound.end).toBeCloseTo(11.9, 1)
  sound.stop()
  expect(gain.setTargetAtTime).toHaveBeenCalledWith(0, 10, expect.any(Number))
  expect(sources[0]!.stop.mock.lastCall![0]).toBeGreaterThan(10)
})

test('is silent until loaded, and a failed recording can be tried again', async () => {
  const { sampler, fetched } = setUp()
  expect(sampler.play(60)).toBeNull()
  fetched.mockResolvedValueOnce({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) })
  await expect(sampler.load(60, 64)).rejects.toThrow('C4')
  expect(sampler.play(60)).toBeNull()
  await sampler.load(60, 64)
  expect(sampler.play(60)).not.toBeNull()
  expect(fetched.mock.calls.flat()).toEqual(['C4', 'Ds4', 'C4'])
})

test('letting go twice, as a key and a closing screen might, is harmless', async () => {
  const { sampler, sources } = setUp()
  await sampler.load(60, 60)
  const sound = sampler.play(60)!
  sound.stop()
  expect(sound.stop).not.toThrow()
  expect(sources).toHaveLength(1)
})

test('every recording is set to one loudness by its louder channel, turned up only so far', () => {
  const sampleOf = (volume: number) =>
    toSample(recorded({ volume }), { createBuffer } as unknown as BaseAudioContext, 0.07)
  expect(sampleOf(0.5).gain * 0.5).toBeCloseTo(0.07)
  expect(sampleOf(0.1).gain * 0.1).toBeCloseTo(0.07)
  expect(sampleOf(0.001).gain).toBe(4)
  expect(sampleOf(0)).toMatchObject({ start: 0, gain: 1 })
})

test('an instrument can be louder than the others', async () => {
  const { sampler, gain } = setUp(0.2)
  await sampler.load(60, 60)
  sampler.play(60)
  expect(gain.value).toBeCloseTo(0.2 / 0.5)
})
