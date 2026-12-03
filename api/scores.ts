import type { VercelRequest, VercelResponse } from '@vercel/node'
import { authorized, respond } from './_lib/respond.js'
import { handleScores } from './_lib/scores.js'
import { supabaseScoreReader } from './_lib/scoreCache.js'

/** Every current score in the shared cache, keyed by TMDB id: `GET /api/scores`. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (!authorized(req, res)) return
  respond(res, await handleScores(supabaseScoreReader()))
}
