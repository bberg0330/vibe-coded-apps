import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Answer } from '../engine/schedule'
import type { ProgressStore } from './progressStore'

// Renaming either one, or the key, would lose what the learner has already saved.
const DATABASE = 'woodshed'
const ANSWERS = 'answers'

interface Schema extends DBSchema {
  [ANSWERS]: { key: string; value: Answer }
}

type Connection = Promise<IDBPDatabase<Schema>>

/** Keeps answers in this browser with IndexedDB, so practice never waits for the network. */
export function createDeviceProgressStore(): ProgressStore {
  let current: Connection | null = null

  function connect(): Connection {
    if (current) return current
    const connection: Connection = openDB<Schema>(DATABASE, 1, {
      upgrade: (database) => void database.createObjectStore(ANSWERS, { keyPath: 'id' }),
      // A newer version of the app, open in another tab, is waiting to change the database.
      blocking: () => drop(connection),
    })
    connection.catch(() => drop(connection))
    current = connection
    return connection
  }

  function drop(connection: Connection) {
    if (current === connection) current = null
    connection.then((database) => database.close()).catch(() => {})
  }

  /** Tries twice, because iPhone and iPad can drop the connection while Safari is in the background. */
  async function withDatabase<T>(work: (database: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    const connection = connect()
    try {
      return await work(await connection)
    } catch {
      drop(connection)
      return work(await connect())
    }
  }

  return {
    loadAnswers: () => withDatabase((database) => database.getAll(ANSWERS)),
    saveAnswer: (answer) => withDatabase(async (database) => void (await database.put(ANSWERS, answer))),
  }
}
