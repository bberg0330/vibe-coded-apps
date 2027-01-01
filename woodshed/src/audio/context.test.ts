import { audioContext, wakeAudio } from './context'

test('there is one context, and a tap or key wakes it after a phone call', () => {
  const resume = vi.fn(() => Promise.resolve())
  const fake = { state: 'running', resume }
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return fake
    }),
  )
  expect(audioContext()).toBe(audioContext())
  document.dispatchEvent(new Event('pointerup'))
  expect(resume).not.toHaveBeenCalled()
  fake.state = 'interrupted'
  document.dispatchEvent(new Event('pointerup'))
  expect(resume).toHaveBeenCalledOnce()
  document.dispatchEvent(new Event('keydown'))
  wakeAudio()
  expect(resume).toHaveBeenCalledTimes(3)
  vi.unstubAllGlobals()
})
