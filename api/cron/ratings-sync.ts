import { handleSchedule } from '@vercel/schedules'
import { syncRatings, DEFAULT_SYNC_BUDGET } from '../_lib/ratings.js'
import { serverKeys } from '../_lib/respond.js'
import { refreshRewind } from '../_lib/rewind.js'
import { checkWatchlist } from '../_lib/alerts.js'
import { supabaseAlertStore, supabaseBackfillStore, supabasePlexStore, supabaseRewindStore, supabaseRtStore, supabaseScoreCache } from '../_lib/scoreCache.js'
import { syncRottenTomatoes, tmdbFilmInfo } from '../_lib/rottenTomatoes.js'
import { syncPlex } from '../_lib/plex.js'

/** Leave headroom under the function's maxDuration (vercel.json) to write results. */
const RUN_FOR_MS = 240_000
/** Time kept back from rating for saving Rewind lists. */
const REWIND_MS = 30_000
/** Time kept back, after Rewind, for reading Rotten Tomatoes pages. */
const RT_MS = 60_000
/** Films looked up on Rotten Tomatoes per run unless RT_SYNC_LIMIT says otherwise. */
const DEFAULT_RT_LIMIT = 600
/** Time kept back, after Rotten Tomatoes, for the watchlist alert check. */
const ALERTS_MS = 30_000
/** Time kept back, after alerts, for copying the shared Plex libraries. */
const PLEX_MS = 45_000

/**
 * Nightly rating sync, run by the `ratings-sync` Vercel Schedule (see
 * vercel.json). The function has a `schedule/v1beta` trigger, so it has no
 * public URL and only Vercel's scheduler can invoke it — no secret to check.
 *
 * Safe to run twice: it only re-checks films that are still due, so a
 * repeated delivery of the same occurrence just finds less to do.
 */
export const POST = handleSchedule(async (metadata) => {
  const cache = supabaseScoreCache()
  if (!cache) throw new Error('score cache not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)')

  const budget = Number(process.env.OMDB_SYNC_BUDGET) || DEFAULT_SYNC_BUDGET
  const keys = serverKeys()
  const backfill = supabaseBackfillStore()
  const deadline = Date.now() + RUN_FOR_MS
  // Rating gets most of the run; Rewind needs only a few TMDB calls per year.
  const summary = await syncRatings(keys, cache, { budget, deadline: deadline - REWIND_MS - RT_MS - ALERTS_MS - PLEX_MS, backfill })
  console.log('ratings-sync', metadata.executionId, JSON.stringify(summary))

  const rewind = supabaseRewindStore()
  if (rewind && backfill && keys.tmdbToken) {
    const result = await refreshRewind(keys.tmdbToken, rewind, { cursor: await backfill.cursor(), deadline: deadline - RT_MS - ALERTS_MS - PLEX_MS })
    console.log('rewind', metadata.executionId, JSON.stringify(result))
  }

  // Rotten Tomatoes pages: Rewind's films first, then every other scored film, newest first. A failure here shouldn't cost the other jobs their time.
  const rt = supabaseRtStore()
  if (rt) {
    try {
      const limit = Number(process.env.RT_SYNC_LIMIT) || DEFAULT_RT_LIMIT
      const result = await syncRottenTomatoes(rt, { limit, deadline: deadline - ALERTS_MS - PLEX_MS, concurrency: 3, delayMs: 250, filmInfo: keys.tmdbToken ? tmdbFilmInfo(keys.tmdbToken) : undefined })
      console.log('rotten-tomatoes', metadata.executionId, JSON.stringify(result))
    } catch (err) {
      console.error('rotten-tomatoes: nightly sync failed', metadata.executionId, err)
    }
  }

  const alerts = supabaseAlertStore()
  if (alerts && keys.tmdbToken) {
    const result = await checkWatchlist(keys.tmdbToken, alerts, { deadline: deadline - PLEX_MS })
    console.log('alerts', metadata.executionId, JSON.stringify(result))
  }

  // Plex last: a friend's sleeping server shouldn't cost the other jobs their time.
  const plex = supabasePlexStore()
  if (plex) {
    try {
      const result = await syncPlex(plex, { key: process.env.PLEX_TOKEN_KEY }, { deadline })
      console.log('plex', metadata.executionId, JSON.stringify(result))
    } catch (err) {
      console.error('plex: nightly sync failed', metadata.executionId, err)
    }
  }
})
