/**
 * The app's one IndexedDB object store: small records of household data kept on this device, by key.
 * Everything in it must be wiped when the session locks (see `lock` in session.ts).
 */
const DB_NAME = 'movie-night'
const OBJECT_STORE = 'household'

/** One record. A seam so tests can use memory instead of IndexedDB. */
export interface RecordBackend<T> {
  get(): Promise<T | null>
  put(value: T): Promise<void>
  remove(): Promise<void>
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(OBJECT_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, act: (os: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(OBJECT_STORE, mode)
      const req = act(tx.objectStore(OBJECT_STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** The record under `key`. Every call rejects where IndexedDB is missing or blocked (private mode, old browser). */
export function indexedDbRecord<T>(key: string): RecordBackend<T> {
  return {
    get: async () => ((await run('readonly', (os) => os.get(key))) as T | undefined) ?? null,
    put: async (value) => { await run('readwrite', (os) => os.put(value, key)) },
    remove: async () => { await run('readwrite', (os) => os.delete(key)) },
  }
}
