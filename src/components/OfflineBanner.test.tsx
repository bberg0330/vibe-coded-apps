import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { OfflineBanner } from './OfflineBanner'

describe('OfflineBanner', () => {
  it('is a polite status line with a decorative icon', () => {
    const { container } = render(<OfflineBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('Offline, showing saved data')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
