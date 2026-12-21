/**
 * Whether the last request to our own API failed for want of a connection (not a server error).
 * Set when a request can't be sent, cleared by the next one that gets an answer, so the
 * offline banner follows what actually happened rather than a guess from navigator.onLine.
 */
let offline = false
const listeners = new Set<() => void>()

export function isOffline(): boolean {
  return offline
}

export function setOffline(next: boolean): void {
  if (offline === next) return
  offline = next
  for (const l of listeners) l()
}

export function subscribeOffline(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const OFFLINE_WRITE_MESSAGE = "You're offline, that wasn't saved."

/** The message for a failed save: the offline wording when there is no connection, else the given one. */
export function writeError(message: string): string {
  return offline ? OFFLINE_WRITE_MESSAGE : message
}
