import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CHECKIN_KINDS, type CheckinKind } from '../../src/lib/feedback.js'
import type { Feeling, Product, Profile, RisesetStore, ShelfRow } from './store.js'

/** The service-role client. Server-only: the key never reaches the browser. */
export function serviceClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

const fail = (what: string, error: { message: string } | null) => {
  if (!error) return
  console.error(`riseset store: ${what} failed`, error.message)
  throw new Error(`${what} failed`)
}

type ProductRow = {
  id: string
  brand: string
  name: string
  step: Product['step']
  active_class: Product['activeClass']
  key_ingredients: string[]
  default_usage: Product['defaultUsage']
}
const PRODUCT_COLUMNS = 'id, brand, name, step, active_class, key_ingredients, default_usage'
const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  brand: r.brand,
  name: r.name,
  step: r.step,
  activeClass: r.active_class,
  keyIngredients: r.key_ingredients,
  defaultUsage: r.default_usage,
})

type ShelfDbRow = {
  id: string
  product_id: string | null
  custom_name: string | null
  custom_brand: string | null
  custom_step: ShelfRow['step'] | null
  custom_active_class: ShelfRow['activeClass']
  usage: ShelfRow['usage']
  in_use: boolean
  products: Pick<ProductRow, 'brand' | 'name' | 'step' | 'active_class'> | null
}
const SHELF_COLUMNS = 'id, product_id, custom_name, custom_brand, custom_step, custom_active_class, usage, in_use, products(brand, name, step, active_class)'
const toShelf = (r: ShelfDbRow): ShelfRow => ({
  id: r.id,
  productId: r.product_id,
  brand: r.products?.brand ?? r.custom_brand,
  name: r.products?.name ?? r.custom_name ?? '',
  step: r.products?.step ?? r.custom_step ?? 'other',
  activeClass: r.products ? r.products.active_class : r.custom_active_class,
  usage: r.usage,
  inUse: r.in_use,
})

/** Escapes a search term for a PostgREST ilike pattern. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_,()*"]/g, ' ')}%`

export function supabaseStore(db: SupabaseClient): RisesetStore {
  return {
    async getProfile(userId) {
      const { data, error } = await db.from('profiles').select('*').eq('user_id', userId).maybeSingle()
      fail('get profile', error)
      if (!data) return null
      return {
        skinType: data.skin_type,
        concerns: data.concerns,
        sensitive: data.sensitive,
        pregnant: data.pregnant,
        morningReminder: data.morning_reminder,
        eveningReminder: data.evening_reminder,
        themePreference: data.theme_preference,
        timeZone: data.time_zone,
      } satisfies Profile
    },
    async updateProfile(userId, p) {
      const row: Record<string, unknown> = { user_id: userId }
      const columns: Record<keyof Profile, string> = {
        skinType: 'skin_type',
        concerns: 'concerns',
        sensitive: 'sensitive',
        pregnant: 'pregnant',
        morningReminder: 'morning_reminder',
        eveningReminder: 'evening_reminder',
        themePreference: 'theme_preference',
        timeZone: 'time_zone',
      }
      for (const [key, column] of Object.entries(columns)) {
        if (key in p) row[column] = p[key as keyof Profile]
      }
      // One upsert: inserts with column defaults, or updates only these columns.
      const { error } = await db.from('profiles').upsert(row, { onConflict: 'user_id' })
      fail('update profile', error)
      return (await this.getProfile(userId))!
    },
    async searchProducts(query, limit) {
      const term = likeTerm(query)
      const { data, error } = await db
        .from('products')
        .select(PRODUCT_COLUMNS)
        .or(`name.ilike.${term},brand.ilike.${term}`)
        .order('brand')
        .limit(limit)
      fail('search products', error)
      return (data ?? []).map(toProduct)
    },
    async getProduct(productId) {
      const { data, error } = await db.from('products').select(PRODUCT_COLUMNS).eq('id', productId).maybeSingle()
      if (error?.code === '22P02') return null // not a uuid
      fail('get product', error)
      return data ? toProduct(data) : null
    },
    async listShelf(userId) {
      const { data, error } = await db.from('shelf_items').select(SHELF_COLUMNS).eq('user_id', userId).order('added_at')
      fail('list shelf', error)
      return ((data ?? []) as unknown as ShelfDbRow[]).map(toShelf)
    },
    async addShelfItem(userId, item) {
      const row: Record<string, unknown> =
        'productId' in item
          ? { user_id: userId, product_id: item.productId, usage: item.usage }
          : {
              user_id: userId,
              custom_name: item.custom.name,
              custom_brand: item.custom.brand ?? null,
              custom_step: item.custom.step,
              custom_active_class: item.custom.activeClass,
              usage: item.usage,
            }
      const { data, error } = await db.from('shelf_items').insert(row).select(SHELF_COLUMNS).single()
      fail('add shelf item', error)
      return toShelf(data as unknown as ShelfDbRow)
    },
    async updateShelfItem(userId, itemId, patch) {
      const update: Record<string, unknown> = {}
      if (patch.usage) update.usage = patch.usage
      if (patch.inUse !== undefined) update.in_use = patch.inUse
      const { data, error } = await db
        .from('shelf_items')
        .update(update)
        .eq('user_id', userId)
        .eq('id', itemId)
        .select(SHELF_COLUMNS)
        .maybeSingle()
      if (error?.code === '22P02') return null
      fail('update shelf item', error)
      return data ? toShelf(data as unknown as ShelfDbRow) : null
    },
    async recentSkinCheckins(userId, since) {
      const { data, error } = await db
        .from('skin_checkins')
        .select('day, feeling')
        .eq('user_id', userId)
        .gte('day', since)
      fail('read skin check-ins', error)
      return (data ?? []) as { day: string; feeling: Feeling }[]
    },
    async addSkinCheckin(userId, day, feeling) {
      const { error } = await db.from('skin_checkins').insert({ user_id: userId, day, feeling })
      fail('add skin check-in', error)
    },
    async deleteSkinCheckins(userId, day) {
      const { data, error } = await db.from('skin_checkins').delete().eq('user_id', userId).eq('day', day).select('id')
      fail('delete skin check-in', error)
      return data?.length ?? 0
    },
    async setStepCheck(userId, { day, routine, shelfItemId, done }) {
      const key = { user_id: userId, day, routine, shelf_item_id: shelfItemId }
      const { error } = done
        ? await db.from('step_checks').upsert(key, { ignoreDuplicates: true })
        : await db.from('step_checks').delete().match(key)
      fail('set step check', error)
    },
    async stepChecksBetween(userId, from, to) {
      const { data, error } = await db
        .from('step_checks')
        .select('day, routine, shelf_item_id')
        .eq('user_id', userId)
        .gte('day', from)
        .lte('day', to)
      fail('read step checks', error)
      return (data ?? []).map((r) => ({ day: r.day as string, routine: r.routine as 'morning' | 'night', shelfItemId: r.shelf_item_id as string }))
    },
    async addFeedback(userId, { kind, body, wouldMiss, topic, context }) {
      const { error } = await db.from('feedback').insert({ user_id: userId, kind, body, would_miss: wouldMiss, topic, context })
      if (error?.code === '23505') return 'duplicate'
      fail('add feedback', error)
      return 'saved'
    },
    async checkinStatus(userId) {
      const [profile, answers] = await Promise.all([
        db.from('profiles').select('created_at').eq('user_id', userId).maybeSingle(),
        db.from('feedback').select('kind').eq('user_id', userId).in('kind', CHECKIN_KINDS),
      ])
      fail('read profile start', profile.error)
      fail('read check-ins', answers.error)
      return {
        createdAt: (profile.data?.created_at as string | undefined) ?? null,
        answered: (answers.data ?? []).map((r) => r.kind as CheckinKind),
      }
    },
  }
}
