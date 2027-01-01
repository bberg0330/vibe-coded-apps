import { playPluck } from './pluck'

test('plays the string at its exact pitch, and says when the sound ends', () => {
  const ramps = {
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    setTargetAtTime: vi.fn(),
  }
  const node = { connect: (next: unknown) => next }
  const string = { ...node, frequency: { value: 0 }, setPeriodicWave: vi.fn(), start: vi.fn(), stop: vi.fn() }
  const context = {
    currentTime: 3,
    destination: {},
    createOscillator: () => string,
    createPeriodicWave: () => ({}),
    createBiquadFilter: () => ({ ...node, frequency: ramps }),
    createGain: () => ({ ...node, gain: ramps }),
  } as unknown as AudioContext

  const { end, stop } = playPluck(context, 45)
  expect(string.frequency.value).toBeCloseTo(110)
  expect(string.start).toHaveBeenCalledWith(3)
  expect(string.stop).toHaveBeenCalledWith(end)
  expect(end).toBeGreaterThan(4)

  stop()
  expect(string.stop.mock.lastCall![0]).toBeLessThan(3.5)
})
