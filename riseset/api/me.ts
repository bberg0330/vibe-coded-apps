import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getMe, putProfile } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `GET /api/me`: profile and shelf. `PUT /api/me`: save quiz answers and settings. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['GET', 'PUT'], ({ store, userId }) =>
    req.method === 'GET' ? getMe(store, userId) : putProfile(store, userId, req.body),
  )
