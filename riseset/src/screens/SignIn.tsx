import { useEffect, useState, type FormEvent } from 'react'
import { Button, TextButton } from '../components/Button'
import { Wordmark } from '../components/Wordmark'
import { supabase } from '../lib/supabase'

export const RESEND_SECONDS = 60
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Sends the magic link. Injected so tests don't touch Supabase. */
export type SendLink = (email: string) => Promise<{ error: string | null }>

/** Emails a Supabase sign-in link that returns to this app's address. */
export const sendMagicLink: SendLink = async (email) => {
  const client = supabase()
  if (!client) return { error: 'Sign-in isn’t set up yet. Try again later.' }
  const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
  return { error: error ? 'We couldn’t send the link. Check the address and try again.' : null }
}

/** Email sign-in (Figma "Sign in" and "Sign in — Check your email"). */
export function SignIn({ sendLink = sendMagicLink }: { sendLink?: SendLink }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  async function send(address: string) {
    setSending(true)
    const result = await sendLink(address)
    setSending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setError(null)
    setSentTo(address)
    setCooldown(RESEND_SECONDS)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const address = email.trim()
    if (!EMAIL.test(address)) {
      setError('That doesn’t look like an email address.')
      return
    }
    void send(address)
  }

  if (sentTo) {
    return (
      <main className="screen screen--centered">
        <div className="stack stack--center">
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" className="icon-accent">
            <rect x="8" y="16" width="48" height="34" rx="8" stroke="currentColor" strokeWidth="3" />
            <path d="M10 20l22 16 22-16" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <h1 className="title-2">Check your email</h1>
          <p className="callout secondary centered">
            We sent a sign-in link to {sentTo}. Open it on this phone to continue. It works for one hour.
          </p>
          {error && <p role="alert" className="field-error">{error}</p>}
        </div>
        <div className="footer">
          <Button variant="secondary" disabled={cooldown > 0 || sending} onClick={() => void send(sentTo)}>
            {cooldown > 0 ? `Send it again in ${cooldown}s` : 'Send it again'}
          </Button>
          <TextButton onClick={() => { setSentTo(null); setCooldown(0) }}>Use a different email</TextButton>
        </div>
      </main>
    )
  }

  return (
    <main className="screen">
      <form className="stack signin" onSubmit={submit} noValidate>
        <Wordmark />
        <h1 className="large-title">Your skin, on a schedule.</h1>
        <p className="callout secondary">Morning and night routines planned around the products you already own.</p>
        <label className="field">
          <span className="footnote secondary">Email</span>
          <input
            className="input"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'email-error' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {error && <p id="email-error" role="alert" className="field-error">{error}</p>}
        <Button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Email me a sign-in link'}</Button>
        <p className="footnote secondary">No password. We’ll send a link that signs you in on this device.</p>
      </form>
      <p className="caption secondary centered footer-note">
        Riseset is for friends and family testing. Skincare guidance only, not medical advice.
      </p>
    </main>
  )
}
