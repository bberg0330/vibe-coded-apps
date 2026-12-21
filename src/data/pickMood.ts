// Tonight's length choice in Pick for us, kept in this browser until the evening is over.
import { RUNTIME_FILTERS, type RuntimeFilter } from './pickForUs.js'

const KEY = 'mn.pickLength'

/** A choice made longer ago than this is a different evening. */
export const MOOD_MAX_AGE_MS = 12 * 60 * 60 * 1000

/**
 * The length chip to open Pick for us on: the one chosen earlier tonight, or Any.
 * A choice lapses after MOOD_MAX_AGE_MS, or as soon as another movie night is logged
 * (`watchCount`, the history's length, is different from when it was chosen).
 * Stored data is untrusted: anything unexpected reads as Any.
 */
export function rememberedLength(watchCount: number, now: number = Date.now()): RuntimeFilter {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return 'any'
    const { filter, at, watches } = raw as Record<string, unknown>
    const known = RUNTIME_FILTERS.some((f) => f.id === filter)
    if (!known || typeof at !== 'number' || watches !== watchCount) return 'any'
    return now - at >= 0 && now - at < MOOD_MAX_AGE_MS ? (filter as RuntimeFilter) : 'any'
  } catch {
    return 'any'
  }
}

/** Remembers tonight's choice; Any forgets it. */
export function rememberLength(filter: RuntimeFilter, watchCount: number, now: number = Date.now()): void {
  try {
    if (filter === 'any') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify({ filter, at: now, watches: watchCount }))
  } catch { /* storage unavailable: the choice just doesn't last */ }
}
