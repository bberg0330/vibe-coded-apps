import { act, fireEvent, render, screen } from '@testing-library/react'
import { checkWithSupabase, SignIn } from './SignIn'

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
    const checkPassword = vi.fn().mockResolvedValue('signedIn')
    render(<SignIn checkPassword={checkPassword} />)
    fill(' sam@example.com ', ' two words ')
    await flush()
    expect(checkPassword).toHaveBeenCalledWith('sam@example.com', ' two words ')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['sam@', 'secret', 'Email', 'That doesn’t look like an email address.'],
    ['sam@example.com', '', 'Password', 'Type your password.'],
  ])('catches a mistake before sending (%s, "%s")', (email, password, field, message) => {
    const checkPassword = vi.fn()
    render(<SignIn checkPassword={checkPassword} />)
    fill(email, password)
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText(field)).toBeInvalid()
    expect(checkPassword).not.toHaveBeenCalled()
  })

  it('sends once while signing in, then can be tried again', async () => {
    let answer = (_: 'failed') => {}
    const checkPassword = vi.fn(() => new Promise<'failed'>((r) => { answer = r }))
    render(<SignIn checkPassword={checkPassword} />)
    fill('sam@example.com', 'secret')
    const button = screen.getByRole('button', { name: 'Signing in…' })
    expect(button).toBeDisabled()
    fireEvent.submit(button.closest('form')!)
    expect(checkPassword).toHaveBeenCalledTimes(1)
    await act(async () => answer('failed'))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('tells a wrong password apart from a connection problem', async () => {
    const checkPassword = vi.fn().mockResolvedValueOnce('wrongDetails').mockResolvedValueOnce('failed')
    render(<SignIn checkPassword={checkPassword} />)
    fill('sam@example.com', 'secret')
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('That email and password don’t match. Check both and try again.')
    expect(screen.getByLabelText('Password')).toBeInvalid()
    fill('sam@example.com', 'secret')
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t sign you in. Try again in a moment.')
    expect(screen.getByLabelText('Password')).toBeValid()
  })

  it('lets iPhone save and fill in the details', () => {
    render(<SignIn checkPassword={vi.fn()} />)
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })
})

describe('checkWithSupabase', () => {
  it.each([
    [null, 'signedIn'],
    [{ code: 'invalid_credentials' }, 'wrongDetails'],
    [{ code: 'over_request_rate_limit' }, 'failed'],
    [{ name: 'AuthRetryableFetchError' }, 'failed'],
  ])('reads %o as %s', async (error, outcome) => {
    auth.signInWithPassword.mockResolvedValueOnce({ error })
    expect(await checkWithSupabase('sam@example.com', 'secret')).toBe(outcome)
  })

  it('survives a browser that can’t save the sign-in', async () => {
    auth.signInWithPassword.mockRejectedValueOnce(new Error('QuotaExceededError'))
    expect(await checkWithSupabase('sam@example.com', 'secret')).toBe('failed')
  })
})
