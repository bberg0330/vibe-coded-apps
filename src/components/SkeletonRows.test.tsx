import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SkeletonRows } from './SkeletonRows'

describe('SkeletonRows', () => {
  it('renders placeholder rows hidden from assistive tech, announcing the label instead', () => {
    render(<SkeletonRows label="Loading cast…" />)
    expect(screen.getAllByTestId('skeleton-row')).toHaveLength(3)
    screen.getAllByTestId('skeleton-row').forEach((r) => expect(r).toHaveAttribute('aria-hidden', 'true'))
    expect(screen.getByText('Loading cast…')).toHaveClass('sr-only')
  })
})
