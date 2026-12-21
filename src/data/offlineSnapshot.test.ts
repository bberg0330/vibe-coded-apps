import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  loadSavedHousehold, scheduleSnapshotSave, clearSavedHousehold, setSnapshotBackendForTests,
  type SavedHousehold, type SnapshotBackend,
} from './offlineSnapshot'
import { emptyStore } from '../types'

function memoryBackend(): SnapshotBackend & { held: SavedHousehold | null; puts: number } {
  const b = {
    held: null as SavedHousehold | null,
    puts: 0,
    get: async () => b.held,
    put: async (v: SavedHousehold) => { b.held = v; b.puts++ },
    remove: async () => { b.held = null },
  }
  return b
}

const read = (marker: string) => () => ({ store: { ...emptyStore(), revision: marker.charCodeAt(0) }, scores: { '1': { critic: 90 } } })

let backend: ReturnType<typeof memoryBackend>
beforeEach(() => {
  vi.useFakeTimers()
  backend = memoryBackend()
  setSnapshotBackendForTests(backend)
})
afterEach(() => {
  setSnapshotBackendForTests(null)
  vi.useRealTimers()
})

describe('offline snapshot', () => {
  it('writes once for a burst of changes, using the state at write time', async () => {
    let latest = 'a'
    scheduleSnapshotSave(() => read(latest)())
    latest = 'b'
    scheduleSnapshotSave(() => read(latest)())
    latest = 'c'
    await vi.advanceTimersByTimeAsync(2000)

    expect(backend.puts).toBe(1)
    expect(backend.held?.store.revision).toBe('c'.charCodeAt(0))
    expect(backend.held?.savedAt).toEqual(expect.any(String))
  })

  it('loads what was saved, and null when nothing was', async () => {
    expect(await loadSavedHousehold()).toBeNull()
    scheduleSnapshotSave(read('x'))
    await vi.advanceTimersByTimeAsync(2000)
    expect((await loadSavedHousehold())?.scores).toEqual({ '1': { critic: 90 } })
  })

  it('wipes the snapshot and cancels a save that was still waiting', async () => {
    scheduleSnapshotSave(read('x'))
    await vi.advanceTimersByTimeAsync(2000)
    scheduleSnapshotSave(read('y'))

    await clearSavedHousehold()
    await vi.advanceTimersByTimeAsync(5000)

    expect(backend.held).toBeNull()
    expect(backend.puts).toBe(1)
  })

  it('treats unreadable storage as no snapshot instead of throwing', async () => {
    backend.get = async () => { throw new Error('blocked') }
    expect(await loadSavedHousehold()).toBeNull()
  })

  it('ignores a failed write', async () => {
    backend.put = async () => { throw new Error('quota') }
    scheduleSnapshotSave(read('x'))
    await expect(vi.advanceTimersByTimeAsync(2000)).resolves.not.toThrow()
  })
})
