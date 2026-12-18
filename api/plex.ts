import type { VercelRequest, VercelResponse } from '@vercel/node'
import { authorized, respond } from './_lib/respond.js'
import { handlePlex } from './_lib/plex.js'
import { supabasePlexStore } from './_lib/scoreCache.js'

/** The household's Plex connection and which films are on Plex (GET); connect, refresh and disconnect (POST). */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!authorized(req, res)) return
  respond(res, await handlePlex(req.method, req.query, req.body, supabasePlexStore(), { key: process.env.PLEX_TOKEN_KEY }))
}
