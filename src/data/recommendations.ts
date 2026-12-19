import { getHistory, getSeenBefore } from './history'
import { apiFetch } from './session'
import { getAllWatchingTonight, getRecentlyWatchedBy } from './watching'
import type { RecommendationWithAttribution } from './recommendationEngine'
import { chooseSource, householdRatings, parseActorFilms, rankForHousehold } from './recommendationRanking'
import type { WatchEntry } from '../types'

export type { RecommendationWithAttribution } from './recommendationEngine'
export { SCORE_FLOOR, overallScore } from './recommendationEngine'

export type Recommendations = {
  source: WatchEntry['movie']
  items: RecommendationWithAttribution[]
}

/** Cap on the number of recommendations shown. */
const MAX_RESULTS = 12

const ENDPOINT = '/api/recommendations'

/**
 * The film recommendations are derived from: the profile's latest finished
 * "watching tonight" film, otherwise the household's most recent history
 * entry. Shared by the recommendation engine and the homepage so the heading
 * and the list can't disagree about which film they're based on.
 */
export function pickSourceMovie(profileId: string): WatchEntry['movie'] | null {
  const latest = getRecentlyWatchedBy(profileId)?.movie ?? getHistory()[0]?.movie ?? null
  const watches = ratedWatches()
  return chooseSource(latest, watches, householdRatings(watches), profileId)
}

/** Every viewing that can carry a rating: movie nights newest first, then Seen before. */
function ratedWatches(): WatchEntry[] {
  return [...getHistory(), ...getSeenBefore()]
}

/**
 * Recommendations for `profileId`: films sharing top-billed cast with the
 * source film (see `pickSourceMovie`), ranked and quality-floored on the
 * server (see `buildRecommendations` in recommendationEngine.ts).
 *
 * The server's list is the same for every household, so the CDN can share
 * it. This drops anything the household has already seen — via the shared
 * `history` array, or via any profile's `nowWatching` entry (which never gets
 * archived into `history`, so it's the only record of a "watched via
 * watching tonight" film), reorders the rest with the household's ratings
 * and the films' scores (see recommendationRanking.ts), and keeps the top `MAX_RESULTS`.
 */
/** Bump when the server's floor or scoring changes: it is part of the CDN's cache key. */
export const LIST_RULE = 'overall-4-calibrated'

export async function getRecommendationsFor(profileId: string): Promise<Recommendations | null> {
  const source = pickSourceMovie(profileId)
  if (!source) return null

  // `rule` names the scoring rule, so lists the CDN cached under an older floor are never served.
  const res = await apiFetch(`${ENDPOINT}?${new URLSearchParams({ source: String(source.tmdbId), rule: LIST_RULE })}`)
  if (!res.ok) throw new Error(`Recommendations request failed with ${res.status}`)
  const body = (await res.json()) as { items: RecommendationWithAttribution[]; actorFilms?: unknown }
  const { items } = body
  // Untrusted shape, and missing from lists cached before it existed.
  const actorFilms = parseActorFilms(body.actorFilms)

  const seen = new Set<number>([
    ...getHistory().map((e) => e.movie.tmdbId),
    ...getSeenBefore().map((e) => e.movie.tmdbId),
    ...getAllWatchingTonight().map((e) => e.movie.tmdbId),
  ])

  const unseen = items.filter((m) => !seen.has(m.tmdbId))
  return { source, items: rankForHousehold(unseen, actorFilms, householdRatings(ratedWatches()), source.tmdbId).slice(0, MAX_RESULTS) }
}
