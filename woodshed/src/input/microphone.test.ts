import type { ListenerMessage } from './listener.worklet'
import { openMicrophone } from './microphone'

vi.mock('./listener.worklet.ts?worker&url', () => ({ default: '/listener.js' }))

const stopTrack = vi.fn()
const getUserMedia = vi.fn()
let track: EventTarget & { stop: () => void }
let port: { onmessage: ((event: { data: ListenerMessage }) => void) | null; postMessage: () => void }

class FakeWorkletNode {
  port = port
  connect() {}
  disconnect() {}
}

function fakeContext(addModule = () => Promise.resolve()) {
  return {
    audioWorklet: { addModule },
    currentTime: 2,
    resume: () => Promise.resolve(),
    createMediaStreamSource: () => ({ connect() {}, disconnect() {} }),
  } as unknown as AudioContext
}

beforeEach(() => {
  stopTrack.mockClear()
  track = Object.assign(new EventTarget(), { stop: stopTrack })
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] })
  port = { onmessage: null, postMessage: vi.fn() }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode)
})

afterEach(() => vi.unstubAllGlobals())

test('asks for the raw sound, with no voice processing', async () => {
  await openMicrophone(fakeContext())
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
})

test.each([
  ['NotAllowedError', 'blocked'],
  ['NotFoundError', 'missing'],
  ['NotReadableError', 'missing'],
])('reports %s as %s', async (name, problem) => {
  getUserMedia.mockRejectedValue(new DOMException('', name))
  await expect(openMicrophone(fakeContext())).rejects.toMatchObject({ problem })
})

test('reports a page that may not use the microphone at all', async () => {
  vi.stubGlobal('navigator', {})
  await expect(openMicrophone(fakeContext())).rejects.toMatchObject({ problem: 'unsupported' })
})

test('lets go of the microphone when the listener will not load', async () => {
  const context = fakeContext(() => Promise.reject(new Error('no')))
  await expect(openMicrophone(context)).rejects.toMatchObject({ problem: 'unsupported' })
  expect(stopTrack).toHaveBeenCalled()
})

test('lets go of the microphone when the listener will not start', async () => {
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      constructor() {
        throw new DOMException('', 'InvalidStateError')
      }
    },
  )
  await expect(openMicrophone(fakeContext())).rejects.toMatchObject({ problem: 'unsupported' })
  expect(stopTrack).toHaveBeenCalled()
})

test('ends a note that is still sounding when it closes', async () => {
  const microphone = await openMicrophone(fakeContext())
  const onNote = vi.fn()
  microphone.onNote(onNote)
  port.onmessage!({ data: { note: { type: 'on', midi: 64, velocity: 1, time: 1, source: 'microphone' } } })
  microphone.close()
  expect(onNote).toHaveBeenLastCalledWith({
    type: 'off',
    midi: 64,
    velocity: 0,
    time: 2,
    source: 'microphone',
  })
})

test('passes notes and pitches on until told to stop, and turns the microphone off on close', async () => {
  const microphone = await openMicrophone(fakeContext())
  const onNote = vi.fn()
  const onPitch = vi.fn()
  const stopNotes = microphone.onNote(onNote)
  microphone.onPitch(onPitch)
  const note = { type: 'on', midi: 64, velocity: 1, time: 1, source: 'microphone' } as const
  const pitch = { frequency: 330, level: 0.1, time: 1 }

  port.onmessage!({ data: { note } })
  port.onmessage!({ data: { pitch } })
  stopNotes()
  port.onmessage!({ data: { note } })
  expect(onNote.mock.calls).toEqual([[note]])
  expect(onPitch.mock.calls).toEqual([[pitch]])

  microphone.close()
  expect(stopTrack).toHaveBeenCalled()
  expect(port.onmessage).toBeNull()
})

test('says when the microphone is unplugged', async () => {
  const microphone = await openMicrophone(fakeContext())
  const onLost = vi.fn()
  microphone.onLost(onLost)
  track.dispatchEvent(new Event('ended'))
  expect(onLost).toHaveBeenCalledOnce()
})
