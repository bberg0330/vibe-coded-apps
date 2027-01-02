import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  clearRememberedLists, loadRememberedLists, rememberList, rememberedList, resetRememberedListsForTests, REMEMBER_MS,
  type RememberedList,
} from './rememberedLists'
import type { RecordBackend } from './householdDb'

type Saved = Record<string, RememberedList>

function memoryBackend() {
  const b = {
    held: null as Saved | null,
    get: vi.fn(async () => b.held),
    put: vi.fn(async (v: Saved) => { b.held = v }),
    remove: vi.fn(async () => { b.held = null }),
  }
  return b satisfies RecordBackend<Saved>
}

/** What a relaunch does: memory is gone, the device's record is not. */
async function relaunch(backend: RecordBackend<Saved>) {
  resetRememberedListsForTests(backend)
  await loadRememberedLists()
}

let backend: ReturnType<typeof memoryBackend>
beforeEach(() => {
  vi.useFakeTimers()
  backend = memoryBackend()
  resetRememberedListsForTests(backend)
})
afterEach(() => { vi.useRealTimers() })

describe('remembered lists', () => {
  it('gives each profile its own list back after a relaunch', async () => {
    rememberList('laura', '100:r', ['a'])
    rememberList('brian', '200:r', ['b'])
    await vi.advanceTimersByTimeAsync(0)
    await relaunch(backend)

    expect(rememberedList('laura', '100:r')).toEqual(['a'])
    expect(rememberedList('brian', '200:r')).toEqual(['b'])
  })

  it('never gives a list for another film, and keeps only the latest', () => {
    rememberList('laura', '100:r', ['a'])
    expect(rememberedList('laura', '200:r')).toBeUndefined()

    rememberList('laura', '200:r', ['b'])
    expect(rememberedList('laura', '100:r')).toBeUndefined()
  })

  it('forgets a list after 7 days', async () => {
    rememberList('laura', '100:r', ['a'])
    vi.advanceTimersByTime(REMEMBER_MS - 1)
    expect(rememberedList('laura', '100:r')).toEqual(['a'])
    vi.advanceTimersByTime(1)
    expect(rememberedList('laura', '100:r')).toBeUndefined()
  })

  it('writes once for the same list, so its age counts from when it arrived', async () => {
    const list = ['a']
    rememberList('laura', '100:r', list)
    vi.advanceTimersByTime(1000)
    rememberList('laura', '100:r', list)
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.put).toHaveBeenCalledTimes(1)
  })

  it('keeps the other profile\'s list when one arrives before the saved ones are read', async () => {
    const saved: Saved = { brian: { key: '200:r', list: ['b'], savedAt: Date.now() } }
    let answer!: (v: Saved | null) => void
    backend.get.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const reading = loadRememberedLists()
    rememberList('laura', '100:r', ['a'])
    answer(saved)
    await reading
    await vi.advanceTimersByTimeAsync(0)

    expect(Object.keys(backend.held ?? {}).sort()).toEqual(['brian', 'laura'])
  })

  it('does not write a list that was waiting when the device locked', async () => {
    rememberList('laura', '100:r', ['a'])
    await clearRememberedLists()
    await vi.advanceTimersByTimeAsync(0)
    expect(backend.held).toBeNull()
  })

  it('wipes memory and the device, and a read still on its way cannot bring the lists back', async () => {
    rememberList('laura', '100:r', ['a'])
    await vi.advanceTimersByTimeAsync(0)
    const saved = backend.held
    let answer!: (v: Saved | null) => void
    backend.get.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const reading = loadRememberedLists()

    await clearRememberedLists()
    answer(saved)
    await reading

    expect(backend.held).toBeNull()
    expect(rememberedList('laura', '100:r')).toBeUndefined()
  })

  it('does not hold launch up when storage hangs or fails', async () => {
    backend.get.mockReturnValue(new Promise(() => {}))
    const hung = loadRememberedLists()
    await vi.advanceTimersByTimeAsync(300)
    await expect(hung).resolves.toBeUndefined()

    backend.get.mockRejectedValue(new Error('blocked'))
    await expect(loadRememberedLists()).resolves.toBeUndefined()
  })
})
