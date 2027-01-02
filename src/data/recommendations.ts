import { getHistory, getSeenBefore } from './history'
import { apiFetch, hasSessionToken } from './session'
import { getAllWatchingTonight, getRecentlyWatchedBy } from './watching'
import type { RecommendationWithAttribution } from './recommendationEngine'
import { chooseSource, householdRatings, parseActorFilms, rankForHousehold, whyThisOne } from './recommendationRanking'
import { PROFILES } from './profiles'
import { loadCached, peekCached } from './recommendationCache'
import { rememberList, rememberedList } from './rememberedLists'
import type { WatchEntry } from '../types'

export type { RecommendationWithAttribution } from './recommendationEngine'
export { SCORE_FLOOR, overallScore } from './recommendationEngine'

/** A recommendation with its one-line caption (see `whyThisOne`); null when there is nothing to say. */
export type RankedRecommendation = RecommendationWithAttribution & { reason?: string | null }

export type Recommendations = {
  source: WatchEntry['movie']
  items: RankedRecommendation[]
}

/** Cap on the number of recommendations shown. */
const MAX_RESULTS = 20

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
/** Bump when the server's floor, scoring or choice of films changes: it is part of the CDN's cache key. */
export const LIST_RULE = 'overall-7-wider-cast'

/** What the server sends for a source film, parsed. The same for every household. */
type ServerList = { items: RecommendationWithAttribution[]; actorFilms: ReturnType<typeof parseActorFilms> }

const listKey = (sourceId: number) => `${sourceId}:${LIST_RULE}`

/**
 * The server's list for a source film: held for a few minutes, shared by prefetch and the screen, never cached
 * on failure. Once here it is also remembered on the device as the profile's latest.
 */
async function fetchServerList(sourceId: number, profileId: string): Promise<ServerList> {
  const list = await requestServerList(sourceId)
  // An answer that lands after the device locked must not put the copy back, nor a late one for an earlier film replace this film's.
  if (hasSessionToken() && pickSourceMovie(profileId)?.tmdbId === sourceId) rememberList(profileId, listKey(sourceId), list)
  return list
}

function requestServerList(sourceId: number): Promise<ServerList> {
  return loadCached(listKey(sourceId), async () => {
    // `rule` names the scoring rule, so lists the CDN cached under an older floor are never served.
    const res = await apiFetch(`${ENDPOINT}?${new URLSearchParams({ source: String(sourceId), rule: LIST_RULE })}`)
    if (!res.ok) throw new Error(`Recommendations request failed with ${res.status}`)
    const body = (await res.json()) as { items?: RecommendationWithAttribution[]; actorFilms?: unknown }
    // A held list is read while Search draws, where a missing one would take the whole app down.
    if (!Array.isArray(body.items)) throw new Error('Recommendations answer has no list')
    // Untrusted shape, and missing from lists cached before it existed.
    return { items: body.items, actorFilms: parseActorFilms(body.actorFilms) }
  })
}

/** The household's half: drops what it has seen and ranks the rest by its ratings. Runs on every read, so a new watch or rating shows at once. */
function forHousehold(list: ServerList, sourceId: number, profileId: string): RankedRecommendation[] {
  const seen = new Set<number>([
    ...getHistory().map((e) => e.movie.tmdbId),
    ...getSeenBefore().map((e) => e.movie.tmdbId),
    ...getAllWatchingTonight().map((e) => e.movie.tmdbId),
  ])
  const unseen = list.items.filter((m) => !seen.has(m.tmdbId))
  const watches = ratedWatches()
  const ratings = householdRatings(watches)
  // Newest first, so the caption names the film the household watched most recently.
  const titles = new Map(watches.map((w) => [w.movie.tmdbId, w.movie.title] as const))
  return rankForHousehold(unseen, list.actorFilms, ratings, sourceId)
    .slice(0, MAX_RESULTS)
    .map((m) => ({ ...m, reason: whyThisOne(m, list.actorFilms, ratings, titles, PROFILES, profileId, sourceId) }))
}

export async function getRecommendationsFor(profileId: string): Promise<Recommendations | null> {
  const source = pickSourceMovie(profileId)
  if (!source) return null
  const list = await fetchServerList(source.tmdbId, profileId)
  return { source, items: forHousehold(list, source.tmdbId, profileId) }
}

/** The list the device remembers for this film. It was written by an earlier version of the app, perhaps, so its shape is checked. */
function rememberedServerList(sourceId: number, profileId: string): ServerList | undefined {
  const list = rememberedList(profileId, listKey(sourceId)) as Partial<ServerList> | undefined
  return Array.isArray(list?.items) && list.items.every((m) => Array.isArray(m?.viaActors)) ? { items: list.items, actorFilms: parseActorFilms(list.actorFilms) } : undefined
}

/**
 * The recommendations if their list has already arrived, else from the list this device remembers,
 * so a screen can draw them on its first render.
 */
export function peekRecommendations(profileId: string): Recommendations | null {
  const source = pickSourceMovie(profileId)
  const list = source && (peekCached<ServerList>(listKey(source.tmdbId)) ?? rememberedServerList(source.tmdbId, profileId))
  return source && list ? { source, items: forHousehold(list, source.tmdbId, profileId) } : null
}

/** Starts the request for the profile's list without waiting for it. A failure is ignored here: the screen asks again. */
export function prefetchRecommendations(profileId: string): void {
  const source = pickSourceMovie(profileId)
  if (source) fetchServerList(source.tmdbId, profileId).catch(() => { /* retried when the screen asks */ })
}
