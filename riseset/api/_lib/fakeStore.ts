import { DEFAULT_PROFILE } from './handlers.js'
import type { CheckinKind } from '../../src/lib/feedback.js'
import type { Feeling, NewFeedback, Product, Profile, Retire, RisesetStore, ShelfRow, Suggestion } from './store.js'

/** In-memory RisesetStore for tests. Keeps rows per user, like the real tables. */
export function fakeStore(products: Product[] = []) {
  const profiles = new Map<string, Profile>()
  const shelves = new Map<string, ShelfRow[]>()
  const skin: { userId: string; day: string; feeling: Feeling }[] = []
  const checks = new Set<string>()
  const feedback: ({ userId: string } & NewFeedback)[] = []
  const suggestions: Suggestion[] = []
  const createdAt = new Map<string, string>()
  let nextId = 1

  /** Like the database function: every id must be the user's own and in use, or nothing changes. */
  const retireAll = (userId: string, retire?: Retire) => {
    if (!retire) return
    const rows = retire.ids.map((id) => shelves.get(userId)?.find((r) => r.id === id && r.inUse))
    if (rows.some((r) => !r)) throw new Error('retire: not every item is in use')
    for (const r of rows) Object.assign(r!, { inUse: false, retiredOn: retire.on })
  }

  const store: RisesetStore = {
    async getProfile(userId) {
      return profiles.get(userId) ?? null
    },
    async updateProfile(userId, patch) {
      const next = { ...(profiles.get(userId) ?? DEFAULT_PROFILE), ...patch }
      if (!profiles.has(userId)) createdAt.set(userId, new Date().toISOString())
      profiles.set(userId, next)
      return { ...next }
    },
    async searchProducts(query, limit) {
      const q = query.toLowerCase()
      return products.filter((p) => `${p.brand} ${p.name}`.toLowerCase().includes(q)).slice(0, limit)
    },
    async getProduct(id) {
      return products.find((p) => p.id === id) ?? null
    },
    async addSuggestion(suggestion) {
      if (!suggestions.some((s) => s.link === suggestion.link && s.name === suggestion.name)) suggestions.push(suggestion)
    },
    async listShelf(userId) {
      return (shelves.get(userId) ?? []).map((r) => ({ ...r }))
    },
    async addShelfItem(userId, item, retire) {
      const product = 'productId' in item ? products.find((p) => p.id === item.productId)! : null
      const details = product
        ? { productId: product.id, brand: product.brand, name: product.name, step: product.step, activeClass: product.activeClass }
        : 'custom' in item
          ? { productId: null, brand: item.custom.brand ?? null, name: item.custom.name, step: item.custom.step, activeClass: item.custom.activeClass }
          : (() => { throw new Error('bad item') })()
      retireAll(userId, retire)
      const row: ShelfRow = { id: `item-${nextId++}`, ...details, usage: item.usage, inUse: true, startedOn: item.startedOn, retiredOn: null, earlier: [] }
      shelves.set(userId, [...(shelves.get(userId) ?? []), row])
      return { ...row }
    },
    async updateShelfItem(userId, itemId, patch, retire) {
      const row = shelves.get(userId)?.find((r) => r.id === itemId)
      if (!row) return null
      retireAll(userId, retire)
      Object.assign(row, patch)
      return { ...row }
    },
    async recentSkinCheckins(userId, since) {
      return skin.filter((s) => s.userId === userId && s.day >= since).map(({ day, feeling }) => ({ day, feeling }))
    },
    async addSkinCheckin(userId, day, feeling) {
      skin.push({ userId, day, feeling })
    },
    async deleteSkinCheckins(userId, day) {
      const before = skin.length
      for (let i = skin.length - 1; i >= 0; i--) if (skin[i].userId === userId && skin[i].day === day) skin.splice(i, 1)
      return before - skin.length
    },
    async setStepCheck(userId, { day, routine, shelfItemId, done }) {
      const key = [userId, day, routine, shelfItemId].join('|')
      if (done) checks.add(key)
      else checks.delete(key)
    },
    async stepChecksBetween(userId, from, to) {
      return [...checks]
        .map((k) => k.split('|'))
        .filter(([u, d]) => u === userId && d >= from && d <= to)
        .map(([, day, routine, shelfItemId]) => ({ day, routine: routine as 'morning' | 'night', shelfItemId }))
    },
    async addFeedback(userId, f) {
      if (f.kind !== 'note' && feedback.some((x) => x.userId === userId && x.kind === f.kind)) return 'duplicate'
      feedback.push({ userId, ...f })
      return 'saved'
    },
    async checkinStatus(userId) {
      const answered = feedback.filter((f) => f.userId === userId && f.kind !== 'note').map((f) => f.kind as CheckinKind)
      return { createdAt: profiles.has(userId) ? createdAt.get(userId) ?? null : null, answered }
    },
  }
  return { store, feedback, skin, suggestions, createdAt }
}
