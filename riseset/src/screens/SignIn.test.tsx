import { act, fireEvent, render, screen } from '@testing-library/react'
import { SignIn, signInWithPassword } from './SignIn'

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: () => ({ auth }) }))

const flush = () => act(async () => {})
const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

describe('SignIn', () => {
  it('sends the trimmed email and the password exactly as typed', async () => {
    const signIn = vi.fn().mockResolvedValue({ error: null })
    render(<SignIn signIn={signIn} />)
    fill(' sam@example.com ', ' two words ')
    await flush()
    expect(signIn).toHaveBeenCalledWith('sam@example.com', ' two words ')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['sam@', 'secret', 'Email', 'That doesn’t look like an email address.'],
    ['sam@example.com', '', 'Password', 'Type your password.'],
  ])('catches a mistake before sending (%s, "%s")', (email, password, field, message) => {
    const signIn = vi.fn()
    render(<SignIn signIn={signIn} />)
    fill(email, password)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText(field)).toBeInvalid()
    expect(signIn).not.toHaveBeenCalled()
  })

  it('sends once while signing in, then shows what went wrong', async () => {
    let answer = (_: { error: string | null }) => {}
    const signIn = vi.fn(() => new Promise<{ error: string | null }>((r) => { answer = r }))
    render(<SignIn signIn={signIn} />)
    fill('sam@example.com', 'secret')
    const button = screen.getByRole('button', { name: 'Signing in…' })
    expect(button).toBeDisabled()
    fireEvent.submit(button.closest('form')!)
    expect(signIn).toHaveBeenCalledTimes(1)
    await act(async () => answer({ error: 'No luck.' }))
    expect(screen.getByRole('alert')).toHaveTextContent('No luck.')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('lets iPhone save and fill in the details', () => {
    render(<SignIn signIn={vi.fn()} />)
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })
})

describe('signInWithPassword', () => {
  it.each([
    [null, null],
    [{ code: 'invalid_credentials' }, 'That email and password don’t match. Check both and try again.'],
    [{ code: 'over_request_rate_limit' }, 'We couldn’t sign you in. Try again in a moment.'],
    [{ name: 'AuthRetryableFetchError' }, 'We couldn’t sign you in. Try again in a moment.'],
  ])('explains %o', async (error, message) => {
    auth.signInWithPassword.mockResolvedValueOnce({ error })
    expect(await signInWithPassword('sam@example.com', 'secret')).toEqual({ error: message })
  })
})
