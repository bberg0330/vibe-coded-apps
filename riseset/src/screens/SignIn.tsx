import { useState, type FormEvent } from 'react'
import { Button } from '../components/Button'
import { Wordmark } from '../components/Wordmark'
import { supabase } from '../lib/supabase'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Signs in with Supabase. Injected so tests don't touch it. */
export type SignInWith = (email: string, password: string) => Promise<{ error: string | null }>

/** Checks the password with Supabase; useSession notices when it's right. */
export const signInWithPassword: SignInWith = async (email, password) => {
  const client = supabase()
  if (!client) return { error: 'Sign-in isn’t set up yet. Try again later.' }
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (!error) return { error: null }
  return {
    error: error.code === 'invalid_credentials'
      ? 'That email and password don’t match. Check both and try again.'
      : 'We couldn’t sign you in. Try again in a moment.',
  }
}

/** Email and password sign-in (Figma "Sign in"). */
export function SignIn({ signIn = signInWithPassword }: { signIn?: SignInWith }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [signingIn, setSigningIn] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (signingIn) return
    const address = email.trim()
    const badEmail = EMAIL.test(address) ? null : 'That doesn’t look like an email address.'
    const noPassword = password ? null : 'Type your password.'
    setEmailError(badEmail)
    setError(noPassword)
    if (badEmail || noPassword) return
    setSigningIn(true)
    const result = await signIn(address, password)
    setSigningIn(false)
    setError(result.error)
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
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'password-error' : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p id="password-error" role="alert" className="field-error">{error}</p>}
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
