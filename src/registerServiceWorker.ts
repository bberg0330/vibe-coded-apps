/**
 * Registers the offline-shell worker (public/sw.js). Production only: in dev a worker
 * would serve stale files while you edit. A failed registration costs the offline shell, nothing else.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
