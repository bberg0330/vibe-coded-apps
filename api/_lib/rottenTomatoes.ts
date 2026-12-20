// Rotten Tomatoes scores, read from each film's public page (there is no API).
// Used by the nightly /api/cron/ratings-sync job. Finding the page: the title
// slug first (m/the_godfather, then m/the_godfather_1972), then Wikidata, which
// records Rotten Tomatoes ids against TMDB ids. A film nothing matched is kept
// as a "not_found" row, with manual_path for fixing it by hand.
import type { FilmRef } from './ratings.js'
import type { RtScoreData } from '../../src/data/scores'
import { tmdbFetch, UpstreamError } from './upstream.js'
import { REFRESH_EVERY_DAYS, stillSettling } from './scoreFreshness.js'

export type RtSentiment = 'POSITIVE' | 'NEGATIVE'
export type RtStatus = 'found' | 'not_found' | 'blocked'
export type RtFoundBy = 'direct' | 'wikidata' | 'search' | 'manual'

/**
 * What a film's page says: the shape the browser gets too (src/data/scores.ts). Scores are null
 * when the page has none (say, not yet reviewed).
 */
export type RtScores = RtScoreData

/**
 * How many people stand behind each score, as the page states them: critic reviews counted in the
 * Tomatometer, and verified audience ratings behind the Popcornmeter (the page gives only a floor,
 * "25,000+ Verified Ratings", so it is that floor). Null when the page gives none, or the score
 * itself is missing. Server-side only: Rewind weighs each score by its count.
 */
export type RtCounts = { criticReviews: number | null; audienceRatings: number | null }

/**
 * A film to look up. Title and year find the page. Rewind's saved lists carry both; films from
 * the score table carry only a year, and the sync fetches the title from TMDB (`FilmInfoLookup`).
 */
export type RtFilm = FilmRef

/** Title and release year from TMDB, or null when TMDB doesn't know the film. */
export type FilmInfo = { title: string; year: number | null }
export type FilmInfoLookup = (tmdbId: number) => Promise<FilmInfo | null>

/** Reads a film's title and year from TMDB. A 404 is "unknown film"; any other failure throws. */
export function tmdbFilmInfo(token: string): FilmInfoLookup {
  return async (tmdbId) => {
    try {
      const d = await tmdbFetch<{ title?: string; release_date?: string }>(token, `/movie/${Math.trunc(tmdbId)}`, {})
      if (!d.title) return null
      const year = Number(d.release_date?.slice(0, 4))
      return { title: d.title, year: Number.isInteger(year) && year > 0 ? year : null }
    } catch (err) {
      if (err instanceof UpstreamError && err.status === 404) return null
      throw err
    }
  }
}

/** What we already know about a film, for deciding whether it's due. */
export type RtKnown = {
  status: RtStatus
  checkedAt: Date
  rtPath: string | null
  manualPath: string | null
  attempts: number
  /** Why the last look came up empty, if it did for a reason other than "no such page". */
  lastError?: string | null
  /** The scores on record, for answering a lookup without opening the page again. */
  scores?: RtScores | null
  /** The counts behind them. */
  counts?: RtCounts | null
  /** False for a page saved before counts were read: it is read once more for them. Absent means unknown, not due. */
  countsRead?: boolean
}

/** What gets stored after a lookup. */
export type RtRecord = {
  tmdbId: number
  status: RtStatus
  rtPath: string | null
  scores: RtScores | null
  /** Saved with the scores; null when the lookup found no page. */
  counts: RtCounts | null
  foundBy: RtFoundBy | null
  attempts: number
  lastError: string | null
  checkedAt: Date
}

export type RtStore = {
  /**
   * The household's films, looked up before anything else: the watchlist's, then history's.
   * Optional: a store without it starts with Rewind's.
   */
  household?(): Promise<RtFilm[]>
  /** Films to look up after the household's (newest Rewind years first). */
  films(): Promise<RtFilm[]>
  /**
   * More films, after Rewind's: every film in the score table that has a year, newest first,
   * `limit` at a time from `offset` (titles come from TMDB). Optional: a store without it
   * looks up Rewind's films only.
   */
  scored?(offset: number, limit: number): Promise<RtFilm[]>
  known(tmdbIds: number[]): Promise<Map<number, RtKnown>>
  /** Saves an outcome. Never touches manual_path, which only a person sets. */
  save(record: RtRecord): Promise<void>
}

const SITE = 'https://www.rottentomatoes.com/'
const WIKIDATA = 'https://query.wikidata.org/sparql'
const CLIENT = 'MovieNight/1.0 (household film app)'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
/** Look again for a page we couldn't find (a page appears when the film is reviewed). */
export const RETRY_NOT_FOUND_DAYS = 30
/** A miss that came with an error (Wikidata down, a page that wouldn't load) is likely a blip: look again soon. */
export const RETRY_ERROR_HOURS = 24
export const RETRY_BLOCKED_HOURS = 24

const percent = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number.parseInt(v, 10) : NaN
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
}
/** A count from a page: a number, or text that starts with one ("25,000+ Verified Ratings"). Null when it isn't. */
const count = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseInt(v.replace(/,/g, ''), 10) : NaN
  return Number.isSafeInteger(n) && n >= 0 ? n : null
}
const sentiment = (v: unknown): RtSentiment | null => (v === 'POSITIVE' || v === 'NEGATIVE' ? v : null)

/** The `{...}` right after `"key":`, parsed. The score objects on the page have no nested braces. */
function scoreObject(html: string, key: string): Record<string, unknown> | null {
  const m = new RegExp(`"${key}":(\\{[^{}]*\\})`).exec(html)
  if (!m) return null
  try {
    const parsed: unknown = JSON.parse(m[1])
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Reads the Tomatometer and Popcornmeter out of a film page, or null if it has neither block. */
export function parseRtPage(html: string): (RtScores & { year: number | null; counts: RtCounts }) | null {
  const critics = scoreObject(html, 'criticsScore')
  const audience = scoreObject(html, 'audienceScore')
  if (!critics && !audience) return null
  const tomatometer = percent(critics?.scorePercent)
  const popcornmeter = percent(audience?.scorePercent)
  const date = /"dateCreated"\s*:\s*"(\d{4})/.exec(html)
  return {
    tomatometer,
    popcornmeter,
    criticsSentiment: tomatometer === null ? null : sentiment(critics?.sentiment),
    audienceSentiment: popcornmeter === null ? null : sentiment(audience?.sentiment),
    certifiedFresh: tomatometer !== null && critics?.certified === true,
    verifiedHot: popcornmeter !== null && audience?.certified === true,
    year: date ? Number(date[1]) : null,
    counts: {
      criticReviews: tomatometer === null ? null : count(critics?.reviewCount ?? critics?.ratingCount),
      audienceRatings: popcornmeter === null ? null : count(audience?.ratingCount ?? audience?.bandedRatingCount),
    },
  }
}

/** Rotten Tomatoes' page name for a title: lowercase words joined by underscores, apostrophes dropped. */
export function titleSlug(title: string): string {
  return title
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

/** Page paths to try, in order. Empty when the title has no usable letters. */
export function slugCandidates(title: string, year: number | null): string[] {
  const base = titleSlug(title)
  if (!base) return []
  return year ? [`m/${base}`, `m/${base}_${year}`] : [`m/${base}`]
}

/** A hand-supplied path or full URL, as `m/slug`; null if it isn't a Rotten Tomatoes film page. */
export function normalizeRtPath(input: string): string | null {
  const m = /^(?:https?:\/\/(?:www\.)?rottentomatoes\.com)?\/?(m\/[a-z0-9_.-]+)\/?(?:[?#].*)?$/i.exec(input.trim())
  return m ? m[1].toLowerCase() : null
}

type PageResult =
  | { kind: 'ok'; html: string }
  | { kind: 'missing' }
  | { kind: 'blocked'; status: number }
  | { kind: 'error'; message: string }

export type RtDeps = { fetch?: typeof fetch }

async function fetchPage(path: string, f: typeof fetch): Promise<PageResult> {
  try {
    const res = await f(SITE + path, { headers: { 'user-agent': CLIENT, accept: 'text/html' }, redirect: 'follow' })
    if (res.status === 404 || res.status === 410) return { kind: 'missing' }
    if (res.status === 403 || res.status === 429 || res.status === 503) return { kind: 'blocked', status: res.status }
    if (!res.ok) return { kind: 'error', message: `HTTP ${res.status}` }
    return { kind: 'ok', html: await res.text() }
  } catch (err) {
    return { kind: 'error', message: err instanceof Error ? err.message : String(err) }
  }
}

/** Wikidata's Rotten Tomatoes id (P1258) for a TMDB movie id (P4947), as `m/slug`; null if none. */
export async function wikidataPath(tmdbId: number, f: typeof fetch): Promise<string | null> {
  const query = `SELECT ?rt WHERE { ?f wdt:P4947 "${Math.trunc(tmdbId)}"; wdt:P1258 ?rt } LIMIT 1`
  const res = await f(`${WIKIDATA}?format=json&query=${encodeURIComponent(query)}`, {
    headers: { 'user-agent': CLIENT, accept: 'application/sparql-results+json' },
  })
  if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`)
  const body: unknown = await res.json()
  const rows = (body as { results?: { bindings?: { rt?: { value?: unknown } }[] } })?.results?.bindings
  const value = rows?.[0]?.rt?.value
  return typeof value === 'string' ? normalizeRtPath(value) : null
}

/**
 * Is this page the right film? Within a year of the expected release year. A page that
 * gives no year can't be confirmed (m/cats is a different film with no date), so it doesn't
 * count; Wikidata or a hand-set path can still reach it.
 */
const yearFits = (pageYear: number | null, year: number | null) => year === null || (pageYear !== null && Math.abs(pageYear - year) <= 1)

export type RtOutcome = Omit<RtRecord, 'tmdbId' | 'attempts' | 'checkedAt'>

/**
 * Finds a film's page and reads its scores. A hand-set path wins and is not
 * year-checked (a person chose it). `blocked` means stop: Rotten Tomatoes is refusing us.
 */
export async function lookUpRt(film: RtFilm, known: RtKnown | undefined, deps: RtDeps = {}): Promise<RtOutcome> {
  const f = deps.fetch ?? fetch
  const year = film.year ?? null
  const failed = (status: RtStatus, lastError: string | null): RtOutcome => ({ status, rtPath: null, scores: null, counts: null, foundBy: null, lastError })
  let transientError: string | null = null

  const tryPath = async (path: string, foundBy: RtFoundBy, verify: boolean): Promise<RtOutcome | null> => {
    const page = await fetchPage(path, f)
    if (page.kind === 'blocked') return failed('blocked', `HTTP ${page.status} from ${path}`)
    if (page.kind === 'error') { transientError = `${path}: ${page.message}`; return null }
    if (page.kind === 'missing') return null
    const parsed = parseRtPage(page.html)
    if (!parsed) { transientError = `${path}: page has no score data`; return null }
    if (verify && !yearFits(parsed.year, year)) return null
    const scores: RtScores = {
      tomatometer: parsed.tomatometer, popcornmeter: parsed.popcornmeter,
      criticsSentiment: parsed.criticsSentiment, audienceSentiment: parsed.audienceSentiment,
      certifiedFresh: parsed.certifiedFresh, verifiedHot: parsed.verifiedHot,
    }
    return { status: 'found', rtPath: path, scores, counts: parsed.counts, foundBy, lastError: null }
  }

  const manual = known?.manualPath ? normalizeRtPath(known.manualPath) : null
  if (known?.manualPath && !manual) console.error('rotten tomatoes: ignoring manual_path that is not a film page', film.tmdbId, known.manualPath)
  if (manual) {
    const r = await tryPath(manual, 'manual', false)
    if (r) return r
  }
  // A page we already found: read it again rather than searching afresh.
  if (known?.status === 'found' && known.rtPath && known.rtPath !== manual) {
    const r = await tryPath(known.rtPath, 'direct', false)
    if (r) return r
  }

  for (const path of slugCandidates(film.title ?? '', year)) {
    const r = await tryPath(path, 'direct', true)
    if (r) return r
  }

  let viaWikidata: string | null = null
  try {
    viaWikidata = await wikidataPath(film.tmdbId, f)
  } catch (err) {
    transientError = err instanceof Error ? err.message : String(err)
  }
  if (viaWikidata && viaWikidata !== manual) {
    const r = await tryPath(viaWikidata, 'wikidata', false)
    if (r) return r
  }

  return failed('not_found', transientError)
}

/** Misses in a row: back to zero once a page is found. */
const nextAttempts = (prior: RtKnown | undefined, status: RtStatus) => (status === 'found' ? 0 : (prior?.attempts ?? 0) + 1)

/** Is a film due for a lookup (never looked up, or its last answer is old enough to redo)? */
export function isDue(film: RtFilm, known: RtKnown | undefined, now: Date): boolean {
  if (!known) return true
  // A fresh manual path on a film we couldn't find: try it now.
  if (known.manualPath && known.status !== 'found') return true
  const age = now.getTime() - known.checkedAt.getTime()
  if (known.status === 'blocked') return age >= RETRY_BLOCKED_HOURS * HOUR_MS
  if (known.status === 'not_found') return age >= (known.lastError ? RETRY_ERROR_HOURS * HOUR_MS : RETRY_NOT_FOUND_DAYS * DAY_MS)
  // A page saved before counts were read: once more, whatever its age, to get them. A look that missed (the page moved) is tried again after a day, not every run.
  if (known.status === 'found' && known.countsRead === false && age >= RETRY_ERROR_HOURS * HOUR_MS) return true
  // A found page: re-read weekly while its scores still move, then never.
  return stillSettling(film, now) && age >= REFRESH_EVERY_DAYS * DAY_MS
}

export type RtSyncOptions = RtDeps & {
  /** Most films looked up in one run. */
  limit: number
  deadline?: number
  now?: Date
  /** Parallel lookups. Kept small: this is someone else's site. */
  concurrency?: number
  /** Pause between a worker's lookups, in ms. */
  delayMs?: number
  sleep?: (ms: number) => Promise<void>
  /** Fills in the title (and a missing year) of films that come without one. */
  filmInfo?: FilmInfoLookup
}

/** How many score-table films one read takes, and how many reads a night may make. */
export const SCORED_PAGE = 500
export const MAX_SCORED_PAGES = 20

export type RtSummary = { checked: number; found: number; notFound: number; blocked: number; due: number; stoppedBy: 'done' | 'limit' | 'deadline' | 'blocked' }

/** Nightly step: looks up the films that are due, newest Rewind years first, and saves each outcome. */
export async function syncRottenTomatoes(store: RtStore, opts: RtSyncOptions): Promise<RtSummary> {
  const now = opts.now ?? new Date()
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const known = new Map<number, RtKnown>()
  const seen = new Set<number>()
  const due: RtFilm[] = []
  /** Adds the due films among `films` to tonight's list. */
  const take = async (films: RtFilm[]) => {
    const fresh = films.filter((f) => !seen.has(f.tmdbId) && Boolean(seen.add(f.tmdbId)))
    for (let i = 0; i < fresh.length; i += 200) {
      for (const [id, k] of await store.known(fresh.slice(i, i + 200).map((f) => f.tmdbId))) known.set(id, k)
    }
    for (const f of fresh) if (isDue(f, known.get(f.tmdbId), now)) due.push(f)
  }

  // The household's films first, then Rewind's, then the rest of the score table, newest year first,
  // until the night is full. A failed household read costs its head start, not the night.
  if (store.household) {
    await take(await store.household().catch((err) => {
      console.error('rotten tomatoes: could not read the household\'s films', err instanceof Error ? err.message : err)
      return []
    }))
  }
  await take(await store.films())
  // Score-table films come without titles; with no way to fetch them, a lookup could only miss.
  if (store.scored && !opts.filmInfo) console.error('rotten tomatoes: no title lookup (TMDB token), so only Rewind films tonight')
  if (store.scored && opts.filmInfo) {
    for (let page = 0; page < MAX_SCORED_PAGES && due.length < opts.limit; page++) {
      if (opts.deadline !== undefined && Date.now() > opts.deadline) break
      const films = await store.scored(page * SCORED_PAGE, SCORED_PAGE)
      await take(films)
      if (films.length < SCORED_PAGE) break
    }
  }
  const summary: RtSummary = { checked: 0, found: 0, notFound: 0, blocked: 0, due: due.length, stoppedBy: 'done' }
  let next = 0
  let halted = false

  const worker = async () => {
    while (!halted) {
      if (summary.checked >= opts.limit) { summary.stoppedBy = 'limit'; return }
      if (opts.deadline !== undefined && Date.now() > opts.deadline) { summary.stoppedBy = 'deadline'; return }
      const queued = due[next++]
      if (!queued) return
      let film: RtFilm = queued
      if (!film.title && opts.filmInfo) {
        try {
          const info = await opts.filmInfo(film.tmdbId)
          if (info) film = { ...queued, title: info.title, year: queued.year ?? info.year }
        } catch (err) {
          // Not a lookup yet, so it doesn't use up one of tonight's; the film stays due.
          console.error('rotten tomatoes: title lookup failed, skipping tonight', film.tmdbId, err instanceof Error ? err.message : err)
          continue
        }
      }
      summary.checked++
      const prior = known.get(film.tmdbId)
      let outcome: RtOutcome
      try {
        outcome = await lookUpRt(film, prior, opts)
      } catch (err) {
        console.error('rotten tomatoes: lookup failed', film.tmdbId, err)
        continue
      }
      // A film we once read keeps its scores (and 'found') when a later look misses or is refused;
      // the lookup's error is still recorded.
      const keep = prior?.status === 'found' && outcome.status !== 'found'
      const record: RtRecord = {
        tmdbId: film.tmdbId, ...outcome, status: keep ? 'found' : outcome.status,
        attempts: nextAttempts(prior, outcome.status),
        checkedAt: now,
      }
      try {
        await store.save(record)
      } catch (err) {
        console.error('rotten tomatoes: could not save', film.tmdbId, err)
        continue
      }
      if (outcome.status === 'found') summary.found++
      else if (outcome.status === 'not_found') {
        summary.notFound++
        if (outcome.lastError) console.error('rotten tomatoes: not found', film.tmdbId, film.title, outcome.lastError)
      } else {
        // Refused: carry on tonight would only dig the hole deeper.
        summary.blocked++
        summary.stoppedBy = 'blocked'
        halted = true
        console.error('rotten tomatoes: blocked, stopping for tonight', outcome.lastError)
        return
      }
      if (opts.delayMs) await sleep(opts.delayMs)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 3) }, worker))
  return summary
}

export type RtOnDemandOptions = RtDeps & {
  /** Titles for films looked up on the site. Without it, only the table answers. */
  filmInfo?: FilmInfoLookup
  /** Most films this request may look up on the site; the rest wait for the nightly run. */
  maxNew?: number
  /** Stop starting new lookups after this time (ms since epoch). */
  deadline?: number
  /** Shared across several calls (one request's batches): how many lookups are left, and whether the site has refused. */
  budget?: RtLookupBudget
  concurrency?: number
  now?: Date
}

/** Site lookups several `rtOnDemand` calls share; a refusal stops them all. */
export type RtLookupBudget = { left: number; halted: boolean }

/** Does a page have a score at all? A page with neither answers as "no score", the same as no page. */
const hasScore = (scores: RtScores | null): scores is RtScores => scores !== null && (scores.tomatometer !== null || scores.popcornmeter !== null)

/** Films one request looks up on the site, at most. Kept small: it's someone else's site, and the person is waiting. */
export const ON_DEMAND_MAX = 8
/** How long one request may keep starting lookups. */
export const ON_DEMAND_MS = 4_000
/** How long one on-demand request to Rotten Tomatoes or Wikidata may take: the person is waiting. */
export const ON_DEMAND_FETCH_MS = 3_000

/** `fetch`, giving up on any request after `ms`. */
export const fetchWithin = (ms: number): typeof fetch => (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(ms) })

/**
 * Rotten Tomatoes scores for a few films, for /api/rt: the table first, then the site for films
 * the table has never seen (and misses due for a retry), up to `maxNew`. Each answered film maps
 * to its scores, or null when it has no page or the page has no score. A film left out had no
 * answer this time (over the cap, past the deadline, a refusal or an error, a miss that came
 * with an error included): ask again later.
 * A refusal isn't saved: the nightly run decides when to go back.
 */
export async function rtOnDemand(store: Pick<RtStore, 'known' | 'save'>, ids: number[], opts: RtOnDemandOptions): Promise<Map<number, RtScores | null>> {
  const now = opts.now ?? new Date()
  const known = await store.known(ids)
  const answers = new Map<number, RtScores | null>()
  const toLook: number[] = []
  for (const id of ids) {
    const k = known.get(id)
    if (k?.status === 'found') answers.set(id, k.scores ?? null)
    // Due by age only: a hand-set path that keeps failing is the nightly run's to retry, not every request's.
    else if (!k || (k.status === 'not_found' && isDue({ tmdbId: id }, { ...k, manualPath: null }, now))) toLook.push(id)
    // A miss that came with an error isn't "no score" yet.
    else if (k.status === 'not_found' && !k.lastError) answers.set(id, null)
    // 'blocked', or an error miss not yet due: no answer yet.
  }

  const filmInfo = opts.filmInfo
  const budget = opts.budget ?? { left: Infinity, halted: false }
  const queue = filmInfo && !budget.halted ? toLook.slice(0, Math.min(opts.maxNew ?? ON_DEMAND_MAX, budget.left)) : []
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined && !budget.halted; id = queue.shift()) {
      if (opts.deadline !== undefined && Date.now() > opts.deadline) return
      if (budget.left <= 0) return
      budget.left--
      const prior = known.get(id)
      try {
        const info = await filmInfo!(id)
        const outcome = await lookUpRt({ tmdbId: id, title: info?.title, year: info?.year ?? null }, prior, opts)
        if (outcome.status === 'blocked') {
          budget.halted = true
          console.error('rotten tomatoes: refused during an on-demand lookup', outcome.lastError)
          return
        }
        await store.save({ tmdbId: id, ...outcome, attempts: nextAttempts(prior, outcome.status), checkedAt: now })
        // A miss that came with an error (a page that timed out, Wikidata down) isn't "no score" yet.
        if (outcome.status === 'found' || !outcome.lastError) answers.set(id, hasScore(outcome.scores) ? outcome.scores : null)
      } catch (err) {
        console.error('rotten tomatoes: on-demand lookup failed', id, err instanceof Error ? err.message : err)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 4) }, worker))
  return answers
}
