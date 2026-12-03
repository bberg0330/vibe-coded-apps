import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from './handlers.js'
import type { RisesetStore } from './store.js'
import { serviceClient, supabaseStore } from './supabaseStore.js'

/** Reads the bearer token from the Authorization header, if there is one. */
export function bearerToken(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header
  const match = value?.match(/^Bearer\s+(\S+)$/i)
  return match ? match[1] : null
}

/** Verifies a Supabase access token and returns the user id, or null. */
export async function userIdFor(db: SupabaseClient, token: string | null): Promise<string | null> {
  if (!token) return null
  const { data, error } = await db.auth.getUser(token)
  if (error && (error.status ?? 500) >= 500) console.error('riseset auth: token check failed', error.message)
  if (error || !data.user) return null
  return data.user.id
}

export function respond(res: VercelResponse, result: Result): void {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.status(result.status).json(result.body)
}

/**
 * Runs a route for a signed-in user: answers 503 when the server isn't set
 * up, 401 without a valid session, 405 for other methods, and 500 (logged)
 * when the store throws.
 */
export async function withUser(
  req: VercelRequest,
  res: VercelResponse,
  methods: string[],
  run: (ctx: { store: RisesetStore; userId: string }) => Promise<Result>,
): Promise<void> {
  if (!req.method || !methods.includes(req.method)) {
    res.setHeader('Allow', methods.join(', '))
    return respond(res, { status: 405, body: { error: 'Method not allowed' } })
  }
  const db = serviceClient()
  if (!db) return respond(res, { status: 503, body: { error: 'Riseset isn’t set up yet: Supabase keys are missing.' } })
  const userId = await userIdFor(db, bearerToken(req.headers.authorization))
  if (!userId) return respond(res, { status: 401, body: { error: 'Sign in to continue.' } })
  try {
    respond(res, await run({ store: supabaseStore(db), userId }))
  } catch (error) {
    console.error(`riseset ${req.method} ${req.url} failed`, error)
    respond(res, { status: 500, body: { error: 'Something went wrong on our side. Try again in a moment.' } })
  }
}
