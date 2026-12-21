import { describe, it, expect, vi, afterEach } from 'vitest'
import { registerServiceWorker } from './registerServiceWorker'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/** Captures the load listener instead of attaching it, so one test's listener can't fire in another. */
function captureLoadListener() {
  let listener: (() => void) | undefined
  vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, fn: () => void) => { if (type === 'load') listener = fn }) as typeof window.addEventListener)
  return () => listener?.()
}

function stubServiceWorker() {
  const register = vi.fn().mockResolvedValue({})
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: { register } })
  return register
}

describe('registerServiceWorker', () => {
  it('registers /sw.js once the page has loaded, in production', () => {
    vi.stubEnv('PROD', true)
    const register = stubServiceWorker()
    const fireLoad = captureLoadListener()
    registerServiceWorker()
    expect(register).not.toHaveBeenCalled()
    fireLoad()
    expect(register).toHaveBeenCalledWith('/sw.js')
  })

  it('does nothing in development, where a worker would serve stale files', () => {
    vi.stubEnv('PROD', false)
    const register = stubServiceWorker()
    const fireLoad = captureLoadListener()
    registerServiceWorker()
    fireLoad()
    expect(register).not.toHaveBeenCalled()
  })

  it('does nothing where the browser has no service workers', () => {
    vi.stubEnv('PROD', true)
    const fireLoad = captureLoadListener()
    expect(() => { registerServiceWorker(); fireLoad() }).not.toThrow()
  })

  it('shrugs off a failed registration', async () => {
    vi.stubEnv('PROD', true)
    const register = stubServiceWorker().mockRejectedValue(new Error('blocked'))
    const fireLoad = captureLoadListener()
    registerServiceWorker()
    fireLoad()
    await Promise.resolve()
    expect(register).toHaveBeenCalled()
  })
})
