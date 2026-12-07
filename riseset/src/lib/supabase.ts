import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * The browser's Supabase client, used only for sign-in. It holds the
 * publishable key; every table read and write goes through /api instead.
 */
let client: SupabaseClient | null | undefined
export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  client = url && key ? createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } }) : null
  return client
}
