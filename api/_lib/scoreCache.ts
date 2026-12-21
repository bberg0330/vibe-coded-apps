// The shared Supabase score cache (the same `movie_night_scores` table
// api/scores.ts serves), for server-side lookups. Optional: without the
// Supabase env vars it returns undefined and lookups just skip the cache.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { BackfillStore, FilmRef, ScoreCache } from './ratings'
import { REWIND_RANKING_VERSION, type RewindReader, type RewindScore, type RewindStore, type SavedYear } from './rewind.js'
import type { AlertStore, SeenAvailability } from './alerts'
import type { Alert } from '../../src/types'
import type { PlexAccount, PlexServer, PlexStore } from './plex'
import type { RtFilm, RtKnown, RtStore } from './rottenTomatoes.js'
import { REFRESH_EVERY_DAYS, parseReleaseDate, settlingFilters } from './scoreFreshness.js'
import type { RtScoreData, ScoreData } from '../../src/data/scores'

const TABLE = 'movie_night_scores'
const DAY = 24 * 60 * 60 * 1000


/**
 * When the critic score switched from Rotten Tomatoes to Metacritic. Every row
 * fetched before it has since been re-fetched for its Metascore (none were left
 * on 2026-12-20), so the nightly sync no longer looks for them; a row from before
 * it still reads as a miss (`currentAnswers`), should one ever appear.
 */
export const METASCORE_SINCE = '2026-11-28T00:00:00Z'

/**
 * Narrows a score-table read to rows that hold a current answer: fetched on or
 * after the Metascore switch. Pending rows (fetched_at null) have no answer
 * yet, and older rows hold a Rotten Tomatoes score (or none), so both read as
 * misses and get looked up on demand instead of waiting for the nightly sync.
 * The one place that decides what "current" means; every live reader uses it.
 */
export function currentAnswers<Q extends { gte(column: string, value: string): Q }>(query: Q): Q {
  return query.gte('fetched_at', METASCORE_SINCE)
}

/**
 * PostgREST filter for rows the nightly sync should look at: never fetched
 * (pending, or legacy rows from before `fetched_at`), and films whose scores
 * still move (see scoreFreshness) past their refresh date. A "no rating" answer
 * is re-read on the same terms: a new film gains scores while it settles; a
 * settled one with none won't.
 */
export function dueFilter(now: Date): string {
  const stale = new Date(now.getTime() - REFRESH_EVERY_DAYS * DAY).toISOString()
  return ['fetched_at.is.null', ...settlingFilters(now).map((f) => `and(${f},fetched_at.lt.${stale})`)].join(',')
}

/**
 * Adds films as pending rows (fetched_at null), which come first in the sync's
 * due list. ignoreDuplicates: a film already on record keeps its row and its
 * scores; the sync refreshes it when it comes due anyway.
 */
/** The household's row in `movie_night_store`: the first, as the app keeps one. */
function householdRow(supabase: SupabaseClient, columns: string) {
  return supabase.from('movie_night_store').select(columns).order('id', { ascending: true }).limit(1).maybeSingle()
}

async function insertPending(supabase: SupabaseClient, films: FilmRef[]) {
  if (films.length === 0) return
  const rows = films.map((f) => ({ tmdb_id: f.tmdbId, year: f.year ?? null }))
  const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'tmdb_id', ignoreDuplicates: true })
  if (error) throw error
}

export function supabaseScoreCache(): ScoreCache | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)

  return {
    async get(tmdbIds) {
      const found = new Map<number, ScoreData>()
      if (tmdbIds.length === 0) return found
      const { data, error } = await currentAnswers(
        supabase.from(TABLE).select('tmdb_id, critic, audience').in('tmdb_id', tmdbIds),
      )
      if (error) throw error
      for (const row of data ?? []) found.set(Number(row.tmdb_id), { critic: row.critic, audience: row.audience })
      return found
    },
    async put(entries) {
      const fetchedAt = new Date().toISOString()
      const rows = [...entries].map(([tmdbId, r]) => ({
        tmdb_id: tmdbId, critic: r.critic ?? null, audience: r.audience ?? null,
        imdb_id: r.imdbId, year: r.year, released: r.released ?? null, fetched_at: fetchedAt,
      }))
      const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'tmdb_id' })
      if (error) throw error
    },
    async markPending(films) {
      await insertPending(supabase, films)
    },
    async due(limit, now) {
      const { data, error } = await supabase
        .from(TABLE)
        .select('tmdb_id, year, released')
        .or(dueFilter(now))
        .order('fetched_at', { ascending: true, nullsFirst: true })
        .order('year', { ascending: false, nullsFirst: false })
        .limit(limit)
      if (error) throw error
      return (data ?? []).map((row) => ({ tmdbId: Number(row.tmdb_id), year: row.year, released: parseReleaseDate(row.released) }))
    },
  }
}

/** A score-table row as the startup load reads it. */
type ScoreRow = { tmdb_id: number; critic: number | null; audience: number | null }

/** Every current answer in the score table, for the browser's startup load (/api/scores). */
export function supabaseScoreReader(): { all(): Promise<Record<string, ScoreData>> } | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)
  return {
    async all() {
      const scores: Record<string, ScoreData> = {}
      // Both tables are read at once. A failure of the Rotten Tomatoes read costs the RT scores, not the OMDb ones.
      const rtRead = readRtScores(supabase).catch((err) => {
        console.error('rotten tomatoes: could not read scores for the browser', err instanceof Error ? err.message : err)
        return new Map<string, RtScoreData | null>()
      })
      const rows = await readAllPages<ScoreRow>((from, to) =>
        currentAnswers(supabase.from(TABLE).select('tmdb_id, critic, audience')).order('tmdb_id').range(from, to))
      for (const row of rows) scores[String(row.tmdb_id)] = { critic: row.critic, audience: row.audience }
      for (const [id, rt] of await rtRead) scores[id] = { ...scores[id], rt }
      return scores
    },
  }
}

/** The most rows one Supabase read returns (the API's max rows): bigger reads go in pages. */
const READ_PAGE_SIZE = 1000

/** Pages read at once. The score cache is ~17 pages, so three waves rather than seventeen round trips. */
const PAGES_PER_WAVE = 8

/**
 * Every row of a read, a wave of pages at a time until a short page. `page` must order its rows,
 * so pages neither skip nor repeat. A wave's pages are asked for together and kept in order; rows
 * after the first short page are dropped (there should be none).
 */
async function readAllPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (let first = 0; ; first += PAGES_PER_WAVE) {
    const wave = await Promise.all(Array.from({ length: PAGES_PER_WAVE }, async (_, i) => {
      const from = (first + i) * READ_PAGE_SIZE
      const { data, error } = await page(from, from + READ_PAGE_SIZE - 1)
      if (error) throw error
      return data ?? []
    }))
    for (const data of wave) {
      rows.push(...data)
      if (data.length < READ_PAGE_SIZE) return rows
    }
  }
}

/** The score columns of a `movie_night_rt` row. */
type RtScoreRow = {
  tomatometer: number | null; popcornmeter: number | null
  critics_sentiment: unknown; audience_sentiment: unknown
  certified_fresh: unknown; verified_hot: unknown
}

/** A row's scores, or null when it has neither. */
function rtScoresFromRow(r: RtScoreRow): RtScoreData | null {
  if (r.tomatometer === null && r.popcornmeter === null) return null
  const call = (v: unknown) => (v === 'POSITIVE' || v === 'NEGATIVE' ? v : null)
  return {
    tomatometer: r.tomatometer, popcornmeter: r.popcornmeter,
    criticsSentiment: call(r.critics_sentiment), audienceSentiment: call(r.audience_sentiment),
    certifiedFresh: r.certified_fresh === true, verifiedHot: r.verified_hot === true,
  }
}

/**
 * Rotten Tomatoes answers by TMDB id, in pages (the API caps one read): the scores of a found
 * page, or null for "no score" (a page with neither, or no page at all). A miss that came with
 * an error is left out, so the browser asks /api/rt again once it's due for a retry.
 */
async function readRtScores(supabase: SupabaseClient): Promise<Map<string, RtScoreData | null>> {
  const out = new Map<string, RtScoreData | null>()
  const rows = await readAllPages<RtScoreRow & { tmdb_id: number; status: string; last_error: string | null }>((from, to) => supabase
    .from('movie_night_rt')
    .select('tmdb_id, status, last_error, tomatometer, popcornmeter, critics_sentiment, audience_sentiment, certified_fresh, verified_hot')
    .in('status', ['found', 'not_found']).order('tmdb_id').range(from, to))
  for (const r of rows) {
    const id = String(r.tmdb_id)
    if (r.status === 'not_found') {
      if (!r.last_error) out.set(id, null)
      continue
    }
    out.set(id, rtScoresFromRow(r))
  }
  return out
}

/** Backfill progress in `movie_night_backfill` (one row), plus "is it stored yet" checks. */
export function supabaseBackfillStore(): BackfillStore | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)

  return {
    async cursor() {
      const { data, error } = await supabase
        .from('movie_night_backfill').select('year, page').eq('id', 'discover').maybeSingle()
      if (error) throw error
      return data ? { year: data.year, page: data.page } : null
    },
    async saveCursor(cursor) {
      const { error } = await supabase
        .from('movie_night_backfill').upsert({ id: 'discover', ...cursor, updated_at: new Date().toISOString() })
      if (error) throw error
    },
    async known(tmdbIds) {
      if (tmdbIds.length === 0) return new Set()
      const { data, error } = await supabase.from(TABLE).select('tmdb_id').in('tmdb_id', tmdbIds)
      if (error) throw error
      return new Set((data ?? []).map((row) => Number(row.tmdb_id)))
    },
  }
}

/** A Rotten Tomatoes row that answers for its film: a page found and read for its counts, or a clean miss. */
const RT_ANSWERED = 'and(status.eq.found,counts_read.eq.true),and(status.eq.not_found,last_error.is.null)'

/** Saved Rewind lists in `movie_night_rewind_years`, plus "has OMDb answered" checks on the score table. */
export function supabaseRewindStore(): RewindStore | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)

  return {
    async saved() {
      const { data, error } = await supabase
        .from('movie_night_rewind_years').select('year, refresh_after, ranking_version, rt_settled, films, contenders')
      if (error) throw error
      const ids = (films: unknown) => (Array.isArray(films) ? films : []).map((f) => f?.tmdbId).filter((id): id is number => typeof id === 'number')
      return new Map((data ?? []).map((row) => {
        // A row from before the column existed, or an unreadable value, counts as the original ranking.
        const version = Number(row.ranking_version ?? 1)
        const saved: SavedYear = { refreshAfter: row.refresh_after ? new Date(row.refresh_after) : null, version: Number.isFinite(version) ? version : 1 }
        // Until Rotten Tomatoes had answered for the whole top of the year, its ids, so the year can re-rank once it has.
        const unsettled = row.rt_settled ? [] : [...ids(row.films), ...ids(row.contenders)]
        if (unsettled.length > 0) saved.unsettledIds = unsettled
        return [Number(row.year), saved]
      }))
    },
    async save(year, films, computedAt, refreshAfter, { contenders, rtSettled }) {
      // Carry forward every film that was ever in this year's list but isn't now,
      // so progress keeps counting a watched film that drops out on a rebuild.
      // Only the nightly job writes here, so read-then-write is safe.
      const { data: prev, error: readError } = await supabase
        .from('movie_night_rewind_years').select('films, former_ids').eq('year', year).maybeSingle()
      if (readError) throw readError
      const now = new Set(films.map((f) => f.tmdbId))
      const before = [...(Array.isArray(prev?.films) ? prev.films.map((f: { tmdbId: number }) => f.tmdbId) : []), ...(prev?.former_ids ?? [])]
      const former = [...new Set(before)].filter((id) => !now.has(id))
      const { error } = await supabase.from('movie_night_rewind_years').upsert({
        year, films, former_ids: former, computed_at: computedAt.toISOString(), refresh_after: refreshAfter?.toISOString() ?? null,
        ranking_version: REWIND_RANKING_VERSION, contenders, rt_settled: rtSettled,
      })
      if (error) throw error
    },
    async scores(tmdbIds) {
      const found = new Map<number, RewindScore>()
      // Chunked: a year can have a few hundred rankable films, too many for one URL.
      // Deliberately not currentAnswers(): a pre-Metascore score (none were left on
      // 2026-12-20) still ranks a film instead of holding it out of the year's list.
      for (let i = 0; i < tmdbIds.length; i += 200) {
        const { data, error } = await supabase
          .from(TABLE).select('tmdb_id, critic, audience').in('tmdb_id', tmdbIds.slice(i, i + 200)).not('fetched_at', 'is', null)
        if (error) throw error
        for (const row of data ?? []) found.set(Number(row.tmdb_id), { critic: row.critic, audience: row.audience })
      }
      // Rotten Tomatoes joins films OMDb has answered, so it never makes a film count as rated.
      // A failure throws like an OMDb one: the year isn't saved half-informed and is tried again tomorrow.
      const rated = [...found.keys()]
      for (let i = 0; i < rated.length; i += 200) {
        const { data, error } = await supabase
          .from('movie_night_rt').select('tmdb_id, status, rt_path, tomatometer, popcornmeter, critics_sentiment, audience_sentiment, certified_fresh, verified_hot, critic_review_count, audience_rating_count')
          .in('tmdb_id', rated.slice(i, i + 200)).eq('status', 'found')
        if (error) throw error
        for (const row of data ?? []) {
          const rt = rtScoresFromRow(row)
          if (rt) found.set(Number(row.tmdb_id), { ...found.get(Number(row.tmdb_id)), rt, rtPath: row.rt_path ?? null, rtCounts: { criticReviews: row.critic_review_count ?? null, audienceRatings: row.audience_rating_count ?? null } })
        }
      }
      return found
    },
    async rtAnswered(tmdbIds) {
      const answered = new Set<number>()
      for (let i = 0; i < tmdbIds.length; i += 200) {
        const { data, error } = await supabase
          // A miss that came with an error (Wikidata down, a page that timed out) isn't an answer yet.
          .from('movie_night_rt').select('tmdb_id').in('tmdb_id', tmdbIds.slice(i, i + 200)).or(RT_ANSWERED)
        if (error) throw error
        for (const row of data ?? []) answered.add(Number(row.tmdb_id))
      }
      return answered
    },
    async queue(films) {
      await insertPending(supabase, films)
    },
  }
}

/** Read-only view of `movie_night_rewind_years` for /api/rewind. */
export function supabaseRewindReader(): RewindReader | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)
  return {
    async years() {
      const { data, error } = await supabase.from('movie_night_rewind_years').select('year, films, former_ids').order('year', { ascending: false })
      if (error) throw error
      return (data ?? [])
        .map((row) => ({
          year: Number(row.year),
          ids: Array.isArray(row.films) ? row.films.map((f: { tmdbId: number }) => f.tmdbId) : [],
          formerIds: (row.former_ids ?? []).map(Number),
        }))
        .filter((y) => y.ids.length > 0)
    },
    async year(year) {
      const { data, error } = await supabase.from('movie_night_rewind_years').select('films, former_ids').eq('year', year).maybeSingle()
      if (error) throw error
      // A saved year with no rankable films is an empty list, not "locked".
      return data && Array.isArray(data.films) ? { films: data.films, formerIds: (data.former_ids ?? []).map(Number) } : null
    },
  }
}

/** Watchlist alerts: `movie_night_watch_availability`, `movie_night_alerts`, and the household store row. */
export function supabaseAlertStore(): AlertStore | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)
  type Row = { id: number; tmdb_id: number; title: string; poster_path: string | null; where: string; kind?: string | null; created_at: string; cleared_by: string[] }
  const toAlert = (r: Row): Alert => ({ id: Number(r.id), tmdbId: Number(r.tmdb_id), title: r.title, posterPath: r.poster_path, where: r.where, kind: r.kind === 'left' ? 'left' : 'available', createdAt: r.created_at })

  return {
    async household() {
      const { data, error } = await householdRow(supabase, 'watchlist, enabled_services, history')
      if (error) throw error
      type Household = Awaited<ReturnType<AlertStore['household']>>
      const row = data as { watchlist?: Household['watchlist']; enabled_services?: Household['enabledServices']; history?: Household['history'] } | null
      return { watchlist: row?.watchlist ?? [], enabledServices: row?.enabled_services ?? [], history: row?.history ?? [] }
    },
    async availability(tmdbIds) {
      const found = new Map<number, SeenAvailability>()
      for (let i = 0; i < tmdbIds.length; i += 200) {
        const { data, error } = await supabase.from('movie_night_watch_availability').select('tmdb_id, watchable, where, missed').in('tmdb_id', tmdbIds.slice(i, i + 200))
        if (error) throw error
        for (const r of data ?? []) found.set(Number(r.tmdb_id), { watchable: Boolean(r.watchable), where: r.where ?? null, missed: Number(r.missed ?? 0) })
      }
      return found
    },
    async saveAvailability(rows, at) {
      const { error } = await supabase.from('movie_night_watch_availability').upsert(
        rows.map((r) => ({ tmdb_id: r.tmdbId, watchable: r.watchable, where: r.where, missed: r.missed ?? 0, checked_at: at.toISOString() })))
      if (error) throw error
    },
    async forgetAvailability(keep) {
      let q = supabase.from('movie_night_watch_availability').delete()
      q = keep.length ? q.not('tmdb_id', 'in', `(${keep.join(',')})`) : q.gte('tmdb_id', 0)
      const { error } = await q
      if (error) throw error
    },
    async addAlerts(rows) {
      const { error } = await supabase.from('movie_night_alerts').insert(
        rows.map((r) => ({ tmdb_id: r.tmdbId, title: r.title, poster_path: r.posterPath, where: r.where, kind: r.kind })))
      if (error) throw error
    },
    async alertsFor(profileId, since) {
      const { data, error } = await supabase
        .from('movie_night_alerts').select('*').gte('created_at', since.toISOString())
        .not('cleared_by', 'cs', `{${profileId}}`).order('created_at', { ascending: false })
      if (error) throw error
      return ((data ?? []) as Row[]).map(toAlert)
    },
    async clear(profileId, ids) {
      // One atomic UPDATE (supabase/migrations/20261124020000_clear_alerts_function.sql),
      // so two profiles clearing at once can't lose each other's clear.
      const { error } = await supabase.rpc('movie_night_clear_alerts', { p_profile: profileId, p_ids: ids ?? null })
      if (error) throw error
    },
  }
}

/** Plex: `movie_night_plex_account` (one row, id 1) and `movie_night_plex_films`. */
export function supabasePlexStore(): PlexStore | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)
  const ACCOUNT = 'movie_night_plex_account'
  const FILMS = 'movie_night_plex_films'
  const servers = (v: unknown): PlexServer[] => (Array.isArray(v) ? v.filter((s): s is PlexServer =>
    typeof s === 'object' && s !== null && typeof s.id === 'string' && typeof s.name === 'string') : [])

  return {
    async account() {
      const { data, error } = await supabase.from(ACCOUNT).select('*').eq('id', 1).maybeSingle()
      if (error) throw error
      if (!data) return null
      const state: PlexAccount['state'] = data.state === 'connected' || data.state === 'expired' ? data.state : 'disconnected'
      return { tokenEnc: data.token_enc ?? null, state, servers: servers(data.servers), checkedAt: data.checked_at ?? null, updatedAt: data.updated_at }
    },
    async connect(tokenEnc) {
      const { error } = await supabase.from(ACCOUNT).upsert({ id: 1, token_enc: tokenEnc, state: 'connected', updated_at: new Date().toISOString() })
      if (error) throw error
    },
    async setState(state, from) {
      const { error } = await supabase.from(ACCOUNT).update({ state, updated_at: new Date().toISOString() }).eq('id', 1).in('state', from)
      if (error) throw error
    },
    async saveSync(list, at) {
      const { error } = await supabase.from(ACCOUNT).update({ servers: list, checked_at: at.toISOString() }).eq('id', 1)
      if (error) throw error
    },
    async upsertFilms(rows, seenAt) {
      const { error } = await supabase.from(FILMS).upsert(rows.map((r) => ({
        tmdb_id: r.tmdbId, server_id: r.serverId, rating_key: r.ratingKey, seen_at: seenAt.toISOString(),
      })))
      if (error) throw error
    },
    async dropUnseen(serverId, before) {
      const { error } = await supabase.from(FILMS).delete().eq('server_id', serverId).lt('seen_at', before.toISOString())
      if (error) throw error
    },
    async dropServersExcept(ids) {
      let q = supabase.from(FILMS).delete()
      // PostgREST quoted list: escape backslashes, then quotes.
      const quoted = ids.map((id) => `"${id.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')
      q = ids.length ? q.not('server_id', 'in', `(${quoted})`) : q.gte('tmdb_id', 0)
      const { error } = await q
      if (error) throw error
    },
    async films(tmdbIds) {
      const { data, error } = await supabase.from(FILMS).select('tmdb_id, server_id, rating_key').in('tmdb_id', tmdbIds)
      if (error) throw error
      return (data ?? []).map((r) => ({ tmdbId: Number(r.tmdb_id), serverId: String(r.server_id), ratingKey: String(r.rating_key) }))
    },
    async purge() {
      // Account first, guarded on still being disconnected: a reconnect in between keeps its films.
      const { data, error } = await supabase.from(ACCOUNT).update({ token_enc: null, servers: [], checked_at: null })
        .eq('id', 1).eq('state', 'disconnected').select('id')
      if (error) throw error
      if (!data?.length) return
      const { error: films } = await supabase.from(FILMS).delete().gte('tmdb_id', 0)
      if (films) throw films
    },
  }
}

/** Rotten Tomatoes lookups in `movie_night_rt`; the film pool is the saved Rewind lists, newest year first. */
export function supabaseRtStore(): RtStore | undefined {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return undefined
  const supabase = createClient(url, key)
  const TABLE_RT = 'movie_night_rt'

  return {
    async household() {
      const { data, error } = await householdRow(supabase, 'watchlist, history')
      if (error) throw error
      const row = data as { watchlist?: { movie?: { tmdbId?: unknown; title?: unknown; year?: unknown } }[]; history?: { movie?: { tmdbId?: unknown; title?: unknown; year?: unknown } }[] } | null
      const out: RtFilm[] = []
      for (const entry of [...(row?.watchlist ?? []), ...(row?.history ?? [])]) {
        const m = entry?.movie
        // The household's own writes, but check the shape anyway: one bad entry shouldn't stop the night.
        if (typeof m?.tmdbId !== 'number' || typeof m?.title !== 'string') continue
        out.push({ tmdbId: m.tmdbId, title: m.title, year: typeof m.year === 'number' ? m.year : null })
      }
      // The household's films carry no release date, and they come first, so take it from the
      // score table: without it a found film would be re-read weekly for a year, not 90 days.
      const released = new Map<number, string | null>()
      for (let i = 0; i < out.length; i += 200) {
        const { data: dated, error: datedError } = await supabase
          .from(TABLE).select('tmdb_id, released').in('tmdb_id', out.slice(i, i + 200).map((f) => f.tmdbId))
        if (datedError) throw datedError
        for (const r of dated ?? []) released.set(Number(r.tmdb_id), parseReleaseDate(r.released))
      }
      return out.map((f) => ({ ...f, released: released.get(f.tmdbId) ?? null }))
    },
    async films() {
      const { data, error } = await supabase.from('movie_night_rewind_years').select('year, films, contenders').order('year', { ascending: false })
      if (error) throw error
      const toFilms = (row: { year: number }, films: unknown): RtFilm[] => {
        const out: RtFilm[] = []
        for (const f of Array.isArray(films) ? films : []) {
          // Saved lists are our own writes, but check the shape anyway: one bad entry shouldn't stop the night.
          if (typeof f?.tmdbId !== 'number' || typeof f?.title !== 'string') continue
          const released = parseReleaseDate(f.releaseDate)
          out.push({ tmdbId: f.tmdbId, title: f.title, year: released ? Number(released.slice(0, 4)) : Number(row.year), released })
        }
        return out
      }
      // Every year's top films first, then every year's contenders, newest year first in each.
      const rows = data ?? []
      return [...rows.flatMap((row) => toFilms(row, row.films)), ...rows.flatMap((row) => toFilms(row, row.contenders))]
    },
    async scored(offset, limit) {
      const { data, error } = await supabase
        .from(TABLE).select('tmdb_id, year, released').not('year', 'is', null)
        .order('year', { ascending: false }).order('tmdb_id').range(offset, offset + limit - 1)
      if (error) throw error
      return (data ?? []).map((r) => ({ tmdbId: Number(r.tmdb_id), year: Number(r.year), released: parseReleaseDate(r.released) }))
    },
    async known(tmdbIds) {
      const { data, error } = await supabase
        .from(TABLE_RT)
        .select('tmdb_id, status, rt_path, manual_path, attempts, checked_at, last_error, tomatometer, popcornmeter, critics_sentiment, audience_sentiment, certified_fresh, verified_hot, critic_review_count, audience_rating_count, counts_read')
        .in('tmdb_id', tmdbIds)
      if (error) throw error
      return new Map((data ?? []).map((r) => [Number(r.tmdb_id), {
        status: r.status as RtKnown['status'], checkedAt: new Date(r.checked_at), rtPath: r.rt_path ?? null,
        manualPath: r.manual_path ?? null, attempts: Number(r.attempts ?? 0), lastError: r.last_error ?? null,
        scores: rtScoresFromRow(r),
        counts: { criticReviews: r.critic_review_count ?? null, audienceRatings: r.audience_rating_count ?? null },
        countsRead: r.counts_read === true,
      }]))
    },
    async save(r) {
      // manual_path is left out on purpose: only a person writes it. With no scores
      // (a miss or a refusal) the earlier page and scores are left as they are.
      const { error } = await supabase.from(TABLE_RT).upsert({
        tmdb_id: r.tmdbId, status: r.status, attempts: r.attempts, last_error: r.lastError, checked_at: r.checkedAt.toISOString(),
        ...(r.scores && {
          rt_path: r.rtPath, found_by: r.foundBy,
          tomatometer: r.scores.tomatometer, popcornmeter: r.scores.popcornmeter,
          critics_sentiment: r.scores.criticsSentiment, audience_sentiment: r.scores.audienceSentiment,
          certified_fresh: r.scores.certifiedFresh, verified_hot: r.scores.verifiedHot,
          critic_review_count: r.counts?.criticReviews ?? null, audience_rating_count: r.counts?.audienceRatings ?? null, counts_read: true,
        }),
      })
      if (error) throw error
    },
  }
}
