import { Button } from './Button'

export type ServiceConnectState = 'disconnected' | 'connected' | 'expired'

const ACTION: Record<ServiceConnectState, { label: string; variant: 'primary' | 'secondary' }> = {
  disconnected: { label: 'Connect', variant: 'primary' },
  connected: { label: 'Disconnect', variant: 'secondary' },
  expired: { label: 'Reconnect', variant: 'primary' },
}

/**
 * A Settings row for a service you connect by signing in (Plex): its name and
 * a status caption on the left, one 44pt button on the right. The button
 * follows the state: Connect, Disconnect (secondary) or Reconnect; an expired
 * sign-in shows its caption in the danger colour. .service-connect-row
 */
export function ServiceConnectRow({ name, state, caption, onAction, busy = false }: {
  name: string
  state: ServiceConnectState
  caption: string
  onAction: () => void
  /** True while a sign-in or disconnect is in flight; disables the button. */
  busy?: boolean
}) {
  const action = ACTION[state]
  return (
    <div className="service-connect-row">
      <div className="service-connect-text">
        <span className="service-connect-name">{name}</span>
        <span className={state === 'expired' ? 'service-connect-caption danger' : 'service-connect-caption'}>{caption}</span>
      </div>
      <Button variant={action.variant} onClick={onAction} disabled={busy}>
        {action.label} <span className="sr-only">{name}</span>
      </Button>
    </div>
  )
}
