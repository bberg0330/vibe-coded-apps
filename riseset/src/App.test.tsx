import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  it('shows the wordmark and sets the mode on <html>', () => {
    render(<App />)
    expect(screen.getByText('riseset')).toBeInTheDocument()
    expect(['morning', 'night']).toContain(document.documentElement.dataset.mode)
  })
})
