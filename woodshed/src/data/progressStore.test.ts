import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import type { Answer } from '../engine/schedule'
import { createDeviceProgressStore } from './deviceProgressStore'
import { createMemoryProgressStore } from './memoryProgressStore'

function answer(id: string, firstTry = true): Answer {
  return { id, cardId: 'treble:E5', instrument: 'guitar', firstTry, at: 1_800_000_000_000 }
}

beforeEach(() => {
  indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe.each([
  ['on the device', createDeviceProgressStore],
  ['in memory', createMemoryProgressStore],
])('answers kept %s', (_, createStore) => {
  test('start empty and come back as they were saved', async () => {
    const store = createStore()
    expect(await store.loadAnswers()).toEqual([])
    await store.saveAnswer(answer('a'))
    await store.saveAnswer(answer('b', false))
    expect(await store.loadAnswers()).toEqual([answer('a'), answer('b', false)])
  })

  test('the same answer saved twice is one answer', async () => {
    const store = createStore()
    await store.saveAnswer(answer('a'))
    await store.saveAnswer(answer('a'))
    expect(await store.loadAnswers()).toEqual([answer('a')])
  })
})

test('answers are still on the device when the app opens again', async () => {
  await createDeviceProgressStore().saveAnswer(answer('a'))
  expect(await createDeviceProgressStore().loadAnswers()).toEqual([answer('a')])
})

test('an answer is saved even if the browser dropped the connection', async () => {
  const store = createDeviceProgressStore()
  await store.saveAnswer(answer('a'))
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementationOnce(() => {
    throw new DOMException('The connection was lost', 'InvalidStateError')
  })
  await store.saveAnswer(answer('b'))
  expect(await store.loadAnswers()).toEqual([answer('a'), answer('b')])
})

test('says so when the browser will not keep anything, and works again once it will', async () => {
  const store = createDeviceProgressStore()
  const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('Storage is turned off', 'SecurityError')
  })
  await expect(store.saveAnswer(answer('a'))).rejects.toThrow('Storage is turned off')
  open.mockRestore()
  await store.saveAnswer(answer('b'))
  expect(await store.loadAnswers()).toEqual([answer('b')])
})

test('lets a newer version of the app in another tab change the database', async () => {
  const store = createDeviceProgressStore()
  await store.saveAnswer(answer('a'))
  const upgraded = await new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.open('woodshed', 2)
    request.onsuccess = () => resolve(true)
    request.onblocked = () => resolve(false)
    request.onerror = () => reject(request.error)
  })
  expect(upgraded).toBe(true)
})
