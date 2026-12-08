import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from './Button'

describe('Button', () => {
  it('is primary by default and adds the secondary class when asked', () => {
    render(<><Button onClick={() => {}}>One</Button><Button variant="secondary" className="x" onClick={() => {}}>Two</Button></>)
    expect(screen.getByRole('button', { name: 'One' })).toHaveClass('btn')
    expect(screen.getByRole('button', { name: 'One' })).not.toHaveClass('btn-secondary')
    expect(screen.getByRole('button', { name: 'Two' })).toHaveClass('btn', 'btn-secondary', 'x')
  })
})
