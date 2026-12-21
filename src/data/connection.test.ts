import { describe, it, expect, afterEach, vi } from 'vitest'
import { isOffline, setOffline, subscribeOffline, writeError, OFFLINE_WRITE_MESSAGE } from './connection'

afterEach(() => setOffline(false))

describe('connection', () => {
  it('words a failed save for the situation', () => {
    expect(writeError("Couldn't save that — is the Movie Night server still running?"))
      .toBe("Couldn't save that — is the Movie Night server still running?")
    setOffline(true)
    expect(writeError("Couldn't save that — is the Movie Night server still running?")).toBe(OFFLINE_WRITE_MESSAGE)
    expect(OFFLINE_WRITE_MESSAGE).toBe("You're offline, that wasn't saved.")
  })

  it('tells subscribers only when the state changes', () => {
    const listener = vi.fn()
    const off = subscribeOffline(listener)
    setOffline(true)
    setOffline(true)
    setOffline(false)
    off()
    setOffline(true)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(isOffline()).toBe(true)
  })
})
