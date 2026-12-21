import { Icon } from './icons'

/**
 * Tells the household the app is showing saved data because it can't reach the server (.offline-banner).
 * A status line, not an error: nothing to tap, and it goes away on its own when the connection returns.
 */
export function OfflineBanner() {
  return (
    <div className="offline-banner" role="status">
      <Icon name="offline" />
      <span>Offline, showing saved data</span>
    </div>
  )
}
