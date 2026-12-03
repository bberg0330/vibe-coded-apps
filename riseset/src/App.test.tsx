import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  afterEach(() => vi.useRealTimers())

  it('shows Morning mode in the morning', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 8, 0) })
    render(<App />)
    expect(screen.getByText('riseset')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Good morning' })).toBeInTheDocument()
    expect(document.documentElement.dataset.mode).toBe('morning')
  })

  it('shows Night mode in the evening', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 3, 20, 0) })
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Good evening' })).toBeInTheDocument()
    expect(document.documentElement.dataset.mode).toBe('night')
  })
})
