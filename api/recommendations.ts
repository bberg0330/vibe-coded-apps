import type { VercelRequest, VercelResponse } from '@vercel/node'
import { waitUntil } from '@vercel/functions'
import { handleRecommendations } from './_lib/lookups.js'
import { authorized, respond, serverKeys } from './_lib/respond.js'
import { supabaseRtStore, supabaseScoreCache } from './_lib/scoreCache.js'

/** Shared recommendation list per source film, cached at the CDN. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (!authorized(req, res)) return
  const result = await handleRecommendations(req.query, serverKeys(), supabaseScoreCache(), supabaseRtStore())
  respond(res, result)
  if (result.after) waitUntil(result.after())
}
