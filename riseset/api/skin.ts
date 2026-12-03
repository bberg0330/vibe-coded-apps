import type { VercelRequest, VercelResponse } from '@vercel/node'
import { addSkinCheckin } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `POST /api/skin`: "How does your skin feel?" from the Adjust flow. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['POST'], ({ store, userId }) => addSkinCheckin(store, userId, req.body, new Date()))
