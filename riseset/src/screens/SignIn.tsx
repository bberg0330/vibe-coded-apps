import { useState, type FormEvent } from 'react'
import { Button } from '../components/Button'
import { Wordmark } from '../components/Wordmark'
import { supabase } from '../lib/supabase'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Outcome = 'signedIn' | 'wrongDetails' | 'failed'
/** Checks an email and password. Injected so tests don't touch Supabase. */
export type CheckPassword = (email: string, password: string) => Promise<Outcome>

/** Checks the password with Supabase; useSession notices when it's right. */
export const checkWithSupabase: CheckPassword = async (email, password) => {
  try {
    const answer = await supabase()?.auth.signInWithPassword({ email, password })
    if (!answer) return 'failed'
    if (!answer.error) return 'signedIn'
    return answer.error.code === 'invalid_credentials' ? 'wrongDetails' : 'failed'
  } catch {
    // For example, the browser has no room to save the sign-in.
    return 'failed'
  }
}

/** Email and password sign-in (Figma "Sign in"). */
export function SignIn({ checkPassword = checkWithSupabase }: { checkPassword?: CheckPassword }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  /** Nothing wrong with what was typed: a connection problem or too many tries. */
  const [failed, setFailed] = useState(false)
  const [signingIn, setSigningIn] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (signingIn) return
    const address = email.trim()
    const badEmail = EMAIL.test(address) ? null : 'That doesn’t look like an email address.'
    const noPassword = password ? null : 'Type your password.'
    setEmailError(badEmail)
    setPasswordError(noPassword)
    setFailed(false)
    if (badEmail || noPassword) return
    setSigningIn(true)
    const outcome = await checkPassword(address, password)
    setSigningIn(false)
    setFailed(outcome === 'failed')
    if (outcome === 'wrongDetails') setPasswordError('That email and password don’t match. Check both and try again.')
  }

  return (
    <main className="screen">
      <form className="stack signin" onSubmit={submit} noValidate>
        <Wordmark />
        <h1 className="large-title">Your skin, on a schedule.</h1>
        <p className="callout secondary">Morning and night routines planned around the products you already own.</p>
        <div className="field">
          <label className="footnote secondary" htmlFor="email">Email</label>
          <input
            id="email"
            className="input"
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 'email-error' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
          {emailError && <p id="email-error" role="alert" className="field-error">{emailError}</p>}
        </div>
        <div className="field">
          <label className="footnote secondary" htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? 'password-error' : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          {passwordError && <p id="password-error" role="alert" className="field-error">{passwordError}</p>}
          {failed && <p role="alert" className="field-error">We couldn’t sign you in. Try again in a moment.</p>}
        </div>
        <Button type="submit" disabled={signingIn}>{signingIn ? 'Signing in…' : 'Sign in'}</Button>
        <p className="footnote secondary">Riseset is invite-only for now. Forgot your password? Ask the person who invited you.</p>
      </form>
      <p className="caption secondary centered footer-note">
        Riseset is for friends and family testing. Skincare guidance only, not medical advice.
      </p>
    </main>
  )
}
