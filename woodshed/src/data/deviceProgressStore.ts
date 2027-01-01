import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Answer } from '../engine/schedule'
import type { ProgressStore } from './progressStore'

// Renaming either one, or the key, would lose what the learner has already saved.
const DATABASE = 'woodshed'
const ANSWERS = 'answers'

interface Schema extends DBSchema {
  [ANSWERS]: { key: string; value: Answer }
}

/** Keeps answers in this browser with IndexedDB, so practice never waits for the network. */
export function createDeviceProgressStore(): ProgressStore {
  let connection: Promise<IDBPDatabase<Schema>> | null = null

  function connect(): Promise<IDBPDatabase<Schema>> {
    connection ??= openDB<Schema>(DATABASE, 1, {
      upgrade: (database) => void database.createObjectStore(ANSWERS, { keyPath: 'id' }),
      // A newer version of the app, open in another tab, is waiting to change the database.
      blocking: disconnect,
    })
    return connection
  }

  function disconnect() {
    connection?.then((database) => database.close()).catch(() => {})
    connection = null
  }

  /** Tries twice, because iPhone and iPad can drop the connection while Safari is in the background. */
  async function use<T>(work: (database: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    try {
      return await work(await connect())
    } catch {
      disconnect()
      return work(await connect())
    }
  }

  return {
    loadAnswers: () => use((database) => database.getAll(ANSWERS)),
    saveAnswer: (answer) => use(async (database) => void (await database.put(ANSWERS, answer))),
  }
}
