import type { Usage } from '../engine/week'
import { api } from './api'
import type { ShelfRow } from './shelf'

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

/**
 * Changes a product on the shelf. Pass `again` on a second try: the first may
 * have been saved with its answer lost, and a product can't be retired twice.
 */
export async function changeProduct(id: string, change: ShelfChange, again = false): Promise<ShelfRow> {
  const body = again && change.retire ? { ...change, retire: stillInUse(change.retire, await savedShelf()) } : change
  const { item } = await api<{ item?: ShelfRow }>(`shelf?id=${encodeURIComponent(id)}`, { method: 'PATCH', body })
  if (!item || typeof item.id !== 'string') throw new Error('We couldn’t save that. Try again in a moment.')
  return item
}
