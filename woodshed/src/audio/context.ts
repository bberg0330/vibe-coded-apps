let shared: AudioContext | null = null

/** The app's one AudioContext, and so its one clock. Ask for it first in a tap: browsers start it asleep otherwise. */
export function audioContext(): AudioContext {
  return (shared ??= new AudioContext())
}
