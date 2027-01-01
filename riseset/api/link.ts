import type { VercelRequest, VercelResponse } from '@vercel/node'
import { withUser } from './_lib/http.js'
import { readLink } from './_lib/productLink.js'

/** `POST /api/link` with `{ url }`: read a shop's product page. */
export default (req: VercelRequest, res: VercelResponse) => withUser(req, res, ['POST'], ({ store }) => readLink(store, req.body))
