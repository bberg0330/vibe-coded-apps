import type { Usage } from '../engine/week'
import { api } from './api'
import { withItem, withRetired, type ShelfRow } from './shelf'

/** What `PATCH /api/shelf?id=` takes. */
export type ShelfChange = { usage?: Usage; inUse?: boolean; retire?: string[] }

/** The shelf as it is saved now. */
export async function savedShelf(): Promise<ShelfRow[]> {
  const me = await api<{ shelf?: ShelfRow[] }>('me')
  if (!Array.isArray(me?.shelf)) throw new Error('We couldn’t load your shelf. Try again in a moment.')
  return me.shelf
}

/** The ids still in use: an earlier try, or another device, may have retired some. */
export const stillInUse = (ids: string[], saved: ShelfRow[]) => ids.filter((id) => saved.some((i) => i.id === id && i.inUse))

async function patch(id: string, body: ShelfChange): Promise<ShelfRow> {
  const { item } = await api<{ item?: ShelfRow }>(`shelf?id=${encodeURIComponent(id)}`, { method: 'PATCH', body })
  if (!item || typeof item.id !== 'string') throw new Error('We couldn’t save that. Try again in a moment.')
  return item
}

/**
 * Changes a product and returns the new shelf. On a second try, pass the shelf
 * as saved now and `tried`, the products earlier tries meant to retire: a try
 * can be saved with its answer lost, so any not in this change come back.
 */
export async function changeProduct(shelf: ShelfRow[], id: string, change: ShelfChange, on: string, tried: string[] = []): Promise<ShelfRow[]> {
  let now = shelf
  for (const other of tried) {
    const wrongly = !change.retire?.includes(other) && now.some((i) => i.id === other && !i.inUse)
    if (wrongly) now = withItem(now, await patch(other, { inUse: true }))
  }
  const retire = change.retire && stillInUse(change.retire, now)
  const current = now.find((i) => i.id === id)
  const done = current && !retire?.length
    && (change.inUse === undefined || change.inUse === current.inUse) && (change.usage === undefined || change.usage === current.usage)
  if (done) return now
  const item = await patch(id, { ...change, ...(retire && { retire }) })
  return withItem(withRetired(now, retire ?? [], item.startedOn ?? on), item)
}
