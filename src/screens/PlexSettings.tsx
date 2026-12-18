import { useEffect, useRef, useState } from 'react'
import { SectionHeading } from '../components/SectionHeading'
import { ServiceConnectRow } from '../components/ServiceConnectRow'
import { disconnectPlex, finishPlexSignIn, refreshPlex, startPlexSignIn, undoDisconnectPlex } from '../api/plex'
import { clearPlexCache } from '../hooks/usePlexFilms'
import type { PlexStatus } from '../types'

/** How long to wait for the user to approve the sign-in on plex.tv. */
const SIGN_IN_TIMEOUT_MS = 3 * 60 * 1000
const POLL_MS = 2000

/** "today 8:02 am", "yesterday 8:02 am", or "16 Dec". */
export function formatChecked(iso: string, now = new Date()): string {
  const at = new Date(iso)
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(now) - day(at)) / 86_400_000)
  if (days === 0) return `today ${time}`
  if (days === 1) return `yesterday ${time}`
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function plexCaption(status: PlexStatus, now = new Date()): string {
  if (status.state === 'expired') return 'Plex sign-in expired — reconnect to keep badges up to date'
  if (status.state !== 'connected') return 'Watch movies from Plex libraries shared with you'
  if (!status.checkedAt) return 'Checking your libraries…'
  const n = status.libraries
  return `${n} ${n === 1 ? 'library' : 'libraries'} · checked ${formatChecked(status.checkedAt, now)}`
}

/**
 * Settings' "Shared with us" section (Figma 03 Screens · 24): one Plex row.
 * Opening it re-syncs the libraries when the last check is old. Hidden when
 * the server isn't set up for Plex. Disconnect hands an Undo to the caller's toast.
 */
export function PlexSettings({ onDisconnected, onError }: {
  onDisconnected?: (undo: () => void) => void
  onError: (message: string | null) => void
}) {
  const [status, setStatus] = useState<PlexStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const mounted = useRef(false)
  const popupRef = useRef<Window | null>(null)
  // Set in the body, not only cleared: StrictMode runs effects twice in dev.
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; popupRef.current?.close() }
  }, [])
  const set = (s: PlexStatus) => { if (mounted.current) setStatus(s) }
  const fail = (message: string) => { if (mounted.current) onError(message) }

  useEffect(() => {
    refreshPlex().then((s) => { clearPlexCache(); set(s) }).catch(() => set({ state: 'unavailable', libraries: 0, checkedAt: null }))
  }, [])

  if (!status || status.state === 'unavailable') return null

  const connect = async () => {
    // Open the window inside the tap, or the browser blocks it as a pop-up.
    const popup = window.open('', 'plex-sign-in')
    // Plex's page gets no handle back to Movie Night.
    if (popup) popup.opener = null
    popupRef.current = popup
    setBusy(true)
    onError(null)
    try {
      const { pinId, authUrl } = await startPlexSignIn()
      if (popup) popup.location.href = authUrl
      else window.open(authUrl, 'plex-sign-in')
      const until = Date.now() + SIGN_IN_TIMEOUT_MS
      while (mounted.current && Date.now() < until) {
        await new Promise((r) => setTimeout(r, POLL_MS))
        const done = await finishPlexSignIn(pinId)
        if (done) { clearPlexCache(); set(done); return }
      }
      fail('Plex sign-in timed out. Try Connect again.')
    } catch {
      fail("Couldn't connect to Plex. Try again in a moment.")
    } finally {
      popup?.close()
      popupRef.current = null
      if (mounted.current) setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    onError(null)
    try {
      set(await disconnectPlex())
      clearPlexCache()
      onDisconnected?.(() => {
        undoDisconnectPlex().then((s) => { clearPlexCache(); set(s) }).catch(() => fail("Couldn't undo that. Connect Plex again."))
      })
    } catch {
      fail("Couldn't disconnect Plex.")
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <section className="settings-section">
      <SectionHeading>Shared with us</SectionHeading>
      <ServiceConnectRow
        name="Plex"
        state={status.state}
        caption={plexCaption(status)}
        busy={busy}
        onAction={status.state === 'connected' ? disconnect : connect}
      />
    </section>
  )
}
