let shared: AudioContext | null = null

/** The app's one AudioContext, and so its one clock. Ask for it first in a tap: browsers start it asleep otherwise. */
export function audioContext(): AudioContext {
  if (!shared) {
    shared = new AudioContext()
    // A phone call or a locked screen puts it to sleep, and the app goes deaf
    // and silent. Coming back wakes it, or the next tap or key where that isn't enough.
    document.addEventListener('visibilitychange', wake)
    // A mouse may wake it on the way down, a finger only on the way up.
    document.addEventListener('pointerdown', wake)
    document.addEventListener('pointerup', wake)
    document.addEventListener('keydown', wake)
  }
  return shared
}

/** Gets sound ready. Call it from the tap that leads to a screen that plays. */
export function wakeAudio(): void {
  audioContext()
  wake()
}

function wake() {
  if (shared && shared.state !== 'running' && !document.hidden) shared.resume().catch(() => {})
}
