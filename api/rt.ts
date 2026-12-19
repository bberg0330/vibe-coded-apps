import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleRt } from './_lib/lookups.js'
import { authorized, respond, serverKeys } from './_lib/respond.js'
import { supabaseRtStore } from './_lib/scoreCache.js'

/** Rotten Tomatoes scores for up to 25 films, looking up a few new ones on the spot: `GET /api/rt?ids=1585,949`. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (!authorized(req, res)) return
  respond(res, await handleRt(req.query, serverKeys(), supabaseRtStore()))
}
