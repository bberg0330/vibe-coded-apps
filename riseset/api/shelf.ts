import type { VercelRequest, VercelResponse } from '@vercel/node'
import { addToShelf, updateShelf } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `POST /api/shelf`: add a product. `PATCH /api/shelf?id=`: change usage, retire or restore it. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['POST', 'PATCH'], ({ store, userId }) =>
    req.method === 'POST' ? addToShelf(store, userId, req.body, new Date()) : updateShelf(store, userId, req.query.id, req.body, new Date()),
  )
