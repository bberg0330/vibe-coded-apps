import type { VercelRequest, VercelResponse } from '@vercel/node'
import { searchProducts } from './_lib/handlers.js'
import { withUser } from './_lib/http.js'

/** `GET /api/products?q=retinal`: search the product catalogue. */
export default (req: VercelRequest, res: VercelResponse) =>
  withUser(req, res, ['GET'], ({ store }) => searchProducts(store, req.query.q))
