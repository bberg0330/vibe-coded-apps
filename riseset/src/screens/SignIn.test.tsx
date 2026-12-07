import { act, fireEvent, render, screen } from '@testing-library/react'
import { RESEND_SECONDS, SignIn } from './SignIn'

const flush = () => act(async () => {})

describe('SignIn', () => {
  it('checks the email format before sending', async () => {
    const sendLink = vi.fn().mockResolvedValue({ error: null })
    render(<SignIn sendLink={sendLink} />)
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'sam@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link' }))
    expect(screen.getByRole('alert')).toHaveTextContent('doesn’t look like an email')
    expect(sendLink).not.toHaveBeenCalled()
  })

  it('sends the link, shows "check your email" and cools down resending', async () => {
    vi.useFakeTimers()
    const sendLink = vi.fn().mockResolvedValue({ error: null })
    render(<SignIn sendLink={sendLink} />)
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: ' sam@example.com ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link' }))
    await flush()
    expect(sendLink).toHaveBeenCalledWith('sam@example.com')
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(screen.getByText(/sam@example.com/)).toBeInTheDocument()
    const resend = screen.getByRole('button', { name: /Send it again in 60s/ })
    expect(resend).toBeDisabled()
    for (let i = 0; i < RESEND_SECONDS; i++) await act(async () => { vi.advanceTimersByTime(1000) })
    expect(screen.getByRole('button', { name: 'Send it again' })).toBeEnabled()
    vi.useRealTimers()
  })

  it('shows the error if sending fails and lets you change the address', async () => {
    const sendLink = vi.fn().mockResolvedValueOnce({ error: 'We couldn’t send the link.' })
    render(<SignIn sendLink={sendLink} />)
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'sam@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link' }))
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('couldn’t send')
  })
})
