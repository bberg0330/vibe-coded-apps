import { audioContext } from './context'

test('there is one context, and a tap wakes it after a phone call', () => {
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
  vi.unstubAllGlobals()
})
