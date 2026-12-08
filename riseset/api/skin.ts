import type { VercelRequest, VercelResponse } from '@vercel/node'
import { addSkinCheckin, deleteSkinCheckin } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `POST /api/skin`: "How does your skin feel?" from the Adjust flow. `DELETE` undoes today's answer. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['POST', 'DELETE'], ({ store, userId }) =>
    req.method === 'DELETE' ? deleteSkinCheckin(store, userId, new Date()) : addSkinCheckin(store, userId, req.body, new Date()))
