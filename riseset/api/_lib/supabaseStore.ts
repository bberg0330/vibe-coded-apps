import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CHECKIN_KINDS, type CheckinKind } from '../../src/lib/feedback.js'
import type { Feeling, Product, Profile, Retire, RisesetStore, ShelfRow } from './store.js'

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
  started_on: string | null
  retired_on: string | null
  earlier_use: ShelfRow['earlier']
  products: Pick<ProductRow, 'brand' | 'name' | 'step' | 'active_class'> | null
}
const SHELF_COLUMNS = 'id, product_id, custom_name, custom_brand, custom_step, custom_active_class, usage, in_use, started_on, retired_on, earlier_use, products(brand, name, step, active_class)'
const toShelf = (r: ShelfDbRow): ShelfRow => ({
  id: r.id,
  productId: r.product_id,
  brand: r.products?.brand ?? r.custom_brand,
  name: r.products?.name ?? r.custom_name ?? '',
  step: r.products?.step ?? r.custom_step ?? 'other',
  activeClass: r.products ? r.products.active_class : r.custom_active_class,
  usage: r.usage,
  inUse: r.in_use,
  startedOn: r.started_on,
  retiredOn: r.retired_on,
  earlier: r.earlier_use,
})

/** Escapes a search term for a PostgREST ilike pattern. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_,()*"]/g, ' ')}%`

export function supabaseStore(db: SupabaseClient): RisesetStore {
  /** Adds (no id) or changes an item and retires others, in one database transaction. */
  async function saveShelfItem(userId: string, itemId: string | null, fields: Record<string, unknown>, retire?: Retire): Promise<ShelfRow | null> {
    const saved = await db.rpc('riseset_save_shelf_item', {
      p_user_id: userId,
      p_item_id: itemId,
      p_fields: fields,
      p_retire: retire?.ids ?? [],
      p_retire_on: retire?.on ?? null,
    })
    fail('save shelf item', saved.error)
    if (!saved.data) return null
    const { data, error } = await db.from('shelf_items').select(SHELF_COLUMNS).eq('user_id', userId).eq('id', saved.data).single()
    fail('read saved shelf item', error)
    return toShelf(data as unknown as ShelfDbRow)
  }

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
    async addSuggestion({ link, name, brand, step, activeClass, ingredients }) {
      const { error } = await db
        .from('product_suggestions')
        .upsert({ link, name, brand, step, active_class: activeClass, ingredients }, { onConflict: 'link,name', ignoreDuplicates: true })
      fail('add suggestion', error)
    },
    async listShelf(userId) {
      const { data, error } = await db.from('shelf_items').select(SHELF_COLUMNS).eq('user_id', userId).order('added_at')
      fail('list shelf', error)
      return ((data ?? []) as unknown as ShelfDbRow[]).map(toShelf)
    },
    async addShelfItem(userId, item, retire) {
      const fields =
        'productId' in item
          ? { product_id: item.productId }
          : {
              custom_name: item.custom.name,
              custom_brand: item.custom.brand ?? null,
              custom_step: item.custom.step,
              custom_active_class: item.custom.activeClass,
            }
      const saved = await saveShelfItem(userId, null, { ...fields, usage: item.usage, started_on: item.startedOn }, retire)
      if (!saved) throw new Error('add shelf item: nothing was saved')
      return saved
    },
    async updateShelfItem(userId, itemId, patch, retire) {
      const fields: Record<string, unknown> = {}
      if (patch.usage) fields.usage = patch.usage
      if (patch.inUse !== undefined) fields.in_use = patch.inUse
      if (patch.startedOn !== undefined) fields.started_on = patch.startedOn
      if (patch.retiredOn !== undefined) fields.retired_on = patch.retiredOn
      if (patch.earlier !== undefined) fields.earlier_use = patch.earlier
      return saveShelfItem(userId, itemId, fields, retire)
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
