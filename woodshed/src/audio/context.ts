let shared: AudioContext | null = null

/** The app's one AudioContext, and so its one clock. Ask for it first in a tap: browsers start it asleep otherwise. */
export function audioContext(): AudioContext {
  if (!shared) {
    shared = new AudioContext()
    // A phone call or a locked screen puts it to sleep, and the app goes deaf
    // and silent. Coming back wakes it, or the next tap where that isn't enough.
    document.addEventListener('visibilitychange', wake)
    document.addEventListener('pointerup', wake)
  }
  return shared
}

function wake() {
  if (shared && shared.state !== 'running' && !document.hidden) shared.resume().catch(() => {})
}
