import type { VercelRequest, VercelResponse } from '@vercel/node'
import { addFeedback } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `POST /api/feedback`: a tester's note or week 1 / week 4 check-in. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['POST'], ({ store, userId }) => addFeedback(store, userId, req.body))
