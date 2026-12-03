import type { VercelRequest, VercelResponse } from '@vercel/node'
import { setCheck } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `POST /api/checks`: tick or untick a routine step. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['POST'], ({ store, userId }) => setCheck(store, userId, req.body, new Date()))
