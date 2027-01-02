import type { CheckinKind, FeedbackTopic, WouldMiss } from '../../src/lib/feedback.js'
import type { Theme } from '../../src/lib/mode.js'
import type { ActiveClass, Step, Usage, PlanDates } from '../../src/engine/week.js'

/** A user's saved quiz answers and settings. */
export type Profile = {
  skinType: 'dry' | 'normal' | 'combination' | 'oily' | 'changes' | null
  concerns: string[]
  sensitive: boolean
  pregnant: boolean
  morningReminder: number
  eveningReminder: number
  themePreference: 'sun' | 'morning' | 'night'
  timeZone: string
}

/** The longest product name and brand the shelf stores. */
export const NAME_MAX = 120
export const BRAND_MAX = 80

export type Product = {
  id: string
  brand: string
  name: string
  step: Step
  activeClass: ActiveClass | null
  keyIngredients: string[]
  defaultUsage: Usage
}

/** A shelf row joined with its catalogue product, if any. */
export type ShelfRow = {
  id: string
  productId: string | null
  brand: string | null
  name: string
  step: Step
  activeClass: ActiveClass | null
  usage: Usage
  inUse: boolean
} & PlanDates

/** What a shelf change may write. */
export type ShelfPatch = Partial<{ usage: Usage; inUse: boolean } & PlanDates>

/** Other products to retire in the same transaction, from `on`. */
export type Retire = { ids: string[]; on: string }

/** A product someone added by name or by link. */
export type CustomProduct = { name: string; brand?: string; step: Step; activeClass: ActiveClass | null }

export type NewShelfItem =
  | { productId: string; usage?: Usage }
  | { custom: CustomProduct; usage?: Usage }

/** A product added by link, for the owner to review for the library. Never says who added it. */
export type Suggestion = { link: string; name: string; brand: string | null; step: Step; activeClass: ActiveClass | null; ingredients: string | null }

export type Feeling = 'tight' | 'red' | 'breakout' | 'fine'
export type FeedbackKind = 'note' | CheckinKind
/** Non-personal context sent with a note: never shelf contents or skin answers. */
export type FeedbackContext = { screen?: string; version?: string; userAgent?: string; mode?: Theme; standalone?: boolean }
export type NewFeedback = { kind: FeedbackKind; body: string; wouldMiss: WouldMiss | null; topic: FeedbackTopic | null; context: FeedbackContext }

/**
 * Everything the API reads and writes. Every method about a person takes the
 * signed-in user's id and only ever touches that user's rows.
 */
export interface RisesetStore {
  getProfile(userId: string): Promise<Profile | null>
  /** Writes only the given fields in one statement (creating the row with defaults if needed); returns the full profile. */
  updateProfile(userId: string, patch: Partial<Profile>): Promise<Profile>
  searchProducts(query: string, limit: number): Promise<Product[]>
  getProduct(productId: string): Promise<Product | null>
  /** Keeps the first suggestion for each link and name; later ones change nothing. */
  addSuggestion(suggestion: Suggestion): Promise<void>
  listShelf(userId: string): Promise<ShelfRow[]>
  /** Adds an item and retires others: both happen or neither does. */
  addShelfItem(userId: string, item: NewShelfItem & { usage: Usage; startedOn: string }, retire?: Retire): Promise<ShelfRow>
  /** Changes an item and retires others: both happen or neither does. */
  updateShelfItem(
    userId: string,
    itemId: string,
    patch: ShelfPatch,
    retire?: Retire,
  ): Promise<ShelfRow | null>
  /** Skin check-ins on or after `since` (YYYY-MM-DD). */
  recentSkinCheckins(userId: string, since: string): Promise<{ day: string; feeling: Feeling }[]>
  addSkinCheckin(userId: string, day: string, feeling: Feeling): Promise<void>
  /** Deletes every check-in on `day`; returns how many there were. */
  deleteSkinCheckins(userId: string, day: string): Promise<number>
  setStepCheck(userId: string, check: { day: string; routine: 'morning' | 'night'; shelfItemId: string; done: boolean }): Promise<void>
  /** Ticks from `from` to `to` inclusive (YYYY-MM-DD). */
  stepChecksBetween(userId: string, from: string, to: string): Promise<{ day: string; routine: 'morning' | 'night'; shelfItemId: string }[]>
  addFeedback(userId: string, feedback: NewFeedback): Promise<'saved' | 'duplicate'>
  /** When the profile was created (ISO timestamp, null before the quiz) and which week check-ins are answered. */
  checkinStatus(userId: string): Promise<{ createdAt: string | null; answered: CheckinKind[] }>
}
