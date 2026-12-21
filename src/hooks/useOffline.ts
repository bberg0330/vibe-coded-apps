import { useSyncExternalStore } from 'react'
import { isOffline, subscribeOffline } from '../data/connection'

/** True while the app is working from saved data because it can't reach the server. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribeOffline, isOffline)
}
