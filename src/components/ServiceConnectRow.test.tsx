import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ServiceConnectRow } from './ServiceConnectRow'

describe('ServiceConnectRow', () => {
  it.each([
    ['disconnected', 'Connect'],
    ['connected', 'Disconnect'],
    ['expired', 'Reconnect'],
  ] as const)('%s offers %s', async (state, label) => {
    const onAction = vi.fn()
    render(<ServiceConnectRow name="Plex" state={state} caption="caption" onAction={onAction} />)
    await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}\\sPlex$`) }))
    expect(onAction).toHaveBeenCalled()
  })

  it('shows an expired caption in the danger colour', () => {
    render(<ServiceConnectRow name="Plex" state="expired" caption="Sign-in expired" onAction={() => {}} />)
    expect(screen.getByText('Sign-in expired')).toHaveClass('danger')
  })

  it('disables the button while busy', () => {
    render(<ServiceConnectRow name="Plex" state="disconnected" caption="" onAction={() => {}} busy />)
    expect(screen.getByRole('button', { name: /^Connect\sPlex$/ })).toBeDisabled()
  })
})
