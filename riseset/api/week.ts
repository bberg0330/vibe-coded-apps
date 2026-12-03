import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getWeek } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `GET /api/week`: this week's plan and today's ticked steps. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['GET'], ({ store, userId }) => getWeek(store, userId, new Date()))
