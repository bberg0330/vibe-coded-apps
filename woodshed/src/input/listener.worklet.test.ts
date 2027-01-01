import type { NoteEvent } from './noteSource'
import { pluckedStrings, SAMPLE_RATE } from './testSounds'

type Processor = { port: { onmessage: () => void }; process: (inputs: Float32Array[][]) => boolean }

test('sends notes and pitches to the page, and stops once told the microphone closed', async () => {
  const postMessage = vi.fn()
  let Listener!: new () => Processor
  vi.stubGlobal('sampleRate', SAMPLE_RATE)
  vi.stubGlobal('currentTime', 0)
  vi.stubGlobal(
    'AudioWorkletProcessor',
    class {
      port = { postMessage }
    },
  )
  vi.stubGlobal(
    'registerProcessor',
    (_name: string, processor: new () => Processor) => (Listener = processor),
  )
  await import('./listener.worklet')
  const processor = new Listener()

  const sound = pluckedStrings(0.5, [{ midi: 64, at: 0 }])
  for (let i = 0; i + 128 <= sound.length; i += 128) {
    vi.stubGlobal('currentTime', i / SAMPLE_RATE)
    expect(processor.process([[sound.subarray(i, i + 128)]])).toBe(true)
  }
  const notes = postMessage.mock.calls.flatMap(([message]) => (message as { note?: NoteEvent }).note ?? [])
  expect(notes.map(({ type, midi }) => [type, midi])).toEqual([['on', 64]])
  expect(postMessage).toHaveBeenCalledWith({ pitch: expect.objectContaining({ level: expect.any(Number) }) })

  // Before the microphone is connected there is no sound at all.
  expect(processor.process([[]])).toBe(true)
  processor.port.onmessage()
  expect(processor.process([[]])).toBe(false)
  vi.unstubAllGlobals()
})
