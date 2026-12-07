import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

/** The current sign-in session: undefined while loading, null when signed out. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    const client = supabase()
    if (!client) {
      setSession(null)
      return
    }
    let changed = false
    const { data } = client.auth.onAuthStateChange((_event, next) => { changed = true; setSession(next) })
    // Only use the initial read if no auth event has already arrived.
    client.auth.getSession().then(({ data }) => { if (!changed) setSession(data.session) })
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}
