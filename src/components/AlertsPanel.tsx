import { useEffect } from 'react'
import { AlertRow } from './AlertRow'
import type { Alert } from '../api/alerts'

/**
 * The bell's alerts panel. It takes the place of the screen below the top
 * bar while open; Escape or the bell closes it. Clear all and Dismiss only
 * clear alerts for the current profile. With one kind of alert the title
 * names it ("Now watchable" or "Just left"); with both it reads "Alerts"
 * over a subheading for each. .alerts-panel
 */
export function AlertsPanel({ alerts, onClose, onOpen, onWatchTonight, onDismiss, onClearAll, isPending }: {
  alerts: Alert[]
  onClose: () => void
  onOpen: (alert: Alert) => void
  onWatchTonight: (alert: Alert) => void
  onDismiss: (alert: Alert) => void
  onClearAll: () => void
  isPending: (tmdbId: number) => boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const arrived = alerts.filter((a) => a.kind !== 'left')
  const left = alerts.filter((a) => a.kind === 'left')
  const both = arrived.length > 0 && left.length > 0
  const title = both || alerts.length === 0 ? 'Alerts' : left.length > 0 ? 'Just left' : 'Now watchable'

  const row = (a: Alert) => (
    <AlertRow
      key={a.id}
      alert={a}
      pending={isPending(a.tmdbId)}
      onOpen={() => onOpen(a)}
      onWatchTonight={() => onWatchTonight(a)}
      onDismiss={() => onDismiss(a)}
    />
  )

  return (
    <section className="alerts-panel" aria-label={title}>
      <div className="alerts-head">
        <h2>{title}</h2>
        {alerts.length > 0 && <button className="alerts-clear" onClick={onClearAll}>Clear all</button>}
      </div>
      {alerts.length === 0 && <p className="empty">All quiet at the box office. We’ll post it here when a watchlist film arrives on your services or for rent, or leaves them all.</p>}
      {both && <h3 className="alerts-subhead">Now watchable</h3>}
      {arrived.map(row)}
      {both && <h3 className="alerts-subhead">Just left</h3>}
      {left.map(row)}
      <p className="empty alerts-note">Alerts clear after 30 days, or once you watch the film.</p>
    </section>
  )
}
