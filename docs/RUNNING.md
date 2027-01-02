# Running Movie Night

## Setup

Local keys live in `.env.local` (gitignored). The dev server reads them; they
never reach the browser, so don't give them a `VITE_` prefix.

- `TMDB_TOKEN`: TMDB **v4 API Read Access Token**, from
  https://www.themoviedb.org/settings/api
- `OMDB_KEY`: from https://www.omdbapi.com/apikey.aspx
- `HOUSEHOLD_PASSCODE` and `SESSION_SECRET` (optional): set both to try the
  passcode screen. Without them, dev accepts any passcode.

Every variable production needs is listed in the [README](../README.md).

Install dependencies:

```bash
npm install
```

## Running

```bash
npm run dev       # this Mac only (localhost)
npm run dev:lan   # also reachable from phones on the same wifi
```

Use `dev:lan` only on your home network: a dev server open to the network
lets anyone on it reach the Mac (see CVE-2026-140097, fixed in Vite 8.3.7+).

Or, from any Terminal window:

```bash
movienight
```

This is a shell function added to `~/.zshrc` that `cd`s into this project
and runs `npm run dev:lan` (before the `dev`/`dev:lan` split it ran
`npm run dev`; update it by hand if it still does) — nothing to remember or paste. It's a personal
convenience on this Mac, not part of the repo.

With `dev:lan`, Vite prints two URLs. The **Network** one (`192.168.x.x`)
is what to open on
a phone on the same wifi — but that IP can change whenever the router
reassigns it (a reboot, a lease renewal), which means resending a new link
every time it does.

**A stable alternative that doesn't change:** your Mac's mDNS hostname,
which iPhones resolve natively with no setup:

```
http://<your-mac-name>.local:5173
```

Find `<your-mac-name>` with:

```bash
scutil --get LocalHostName
```

Bookmark that `.local` URL on both phones once, and it keeps working even
after the IP changes — only the Mac being awake and the server running
still matter. The Mac must be awake with the server running either way.

## Tests

```bash
npm test
```

Tests stub `fetch` and never call the live APIs, so they run without keys.

CI (`.github/workflows/ci.yml`) runs `npm test` and `npm run build` on every
pull request and on pushes to `main`, for each app. `main` requires all three
jobs so auto-merge waits for them: `test-and-build` (Movie Night), `riseset` and
`woodshed`. Vercel's checks aren't required, since most branches skip them.

## Deploying

Merging to `main` deploys the apps whose files changed, for all three apps in
the repo. The *Deploy* workflow (`.github/workflows/deploy.yml`) compares `main`
with each app's `production/<app>` branch (`movie-night`, `riseset`, `woodshed`)
and pushes `main`'s files to the ones that differ. Each Vercel project deploys
to production from its own branch. Markdown and `docs/` changes deploy nothing.

The run waits for Vercel and fails if a deploy does, for example at the limit of
100 a day. The next merge tries again. To try sooner, or to deploy an app after
changing its environment variables: GitHub → Actions → *Deploy* → *Run workflow*,
and pick the app.

## Navigation and reloading

The URL reflects where you are — search, a film's cast, or an actor's
filmography — so reloading the page or returning after iOS has unloaded
the tab lands you back where you left off, not at a blank search box. The
iPhone back-swipe gesture works the same way any website's does.

A URL you've bookmarked or sent yourself still works even if the film's
title has since changed on TMDB — only the trailing ID in the URL is
actually used to look anything up.

## Where your data lives

**Production** keeps the household's data in Supabase: history, watchlist, what's
being watched and service settings in `movie_night_store`, and the score cache
in `movie_night_scores`. Every device reads and writes through `/api/*`.

**Local dev** never touches Supabase. `npm run dev` keeps its own copy in files,
separate from production:

- `data/store.json` holds the same household data. Each change is committed to
  the local git repo automatically, so `git log data/store.json` shows the
  history.
- `data/scores.json` is the local score cache. It is gitignored because it can
  be regenerated.

If the app says it can't reach the Movie Night server during local dev, restart
it with `npm run dev:lan` (or `npm run dev` if you only use it on the Mac).

## Offline shell

`public/sw.js` is a small service worker that keeps the app shell (the page and its built files) and the
last 300 or so TMDB posters on the device, so the app opens on bad signal. It is registered in production
builds only (`src/registerServiceWorker.ts`).

- It never touches `/api/*` or anything but GET, so household data and the passcode session behave as before.
- The page is network-first (3 second timeout): online, a new release always wins. The kept copy is only
  the fallback. A device gets the offline shell from its second visit, once the first has been cached.
- **Rollback:** set `KILL_SWITCH` to `true` at the top of `public/sw.js` and deploy. Each device's next
  visit installs that version, which deletes the worker's caches and unregisters it. To drop what devices
  have cached without removing the worker, bump `SHELL_CACHE` or `IMAGE_CACHE`.

### Saved household data

The worker never caches API answers. Instead the app keeps its own read-only copy of the last store and score
cache in IndexedDB (`src/data/offlineSnapshot.ts`, database `movie-night`), written shortly after each
successful store answer. If the store can't be reached at launch, the app opens on that copy with an
"Offline, showing saved data" banner, and a failed save says "You're offline, that wasn't saved." Nothing is
queued: writes are simply refused until the connection is back, when the app refreshes itself.

- Each profile's last "Because you watched" list is kept in the same database (`src/data/rememberedLists.ts`),
  so the row can draw at launch and offline. It shows for up to 7 days, and only while the film it is based on
  is still the same. A row already on screen stays put; the fresh list shows the next time Search opens.
- Both copies are deleted when the server answers 401 (the device locks). They are never sent anywhere.
- A device with no copy (never loaded the app online) still gets the "Can't reach the Movie Night server" screen.
- TMDB-backed screens (search, Cast) keep their own error and retry state.

## Notes

- Region is hardcoded to US.
- Provider IDs were verified on 2026-08-08. If a service's results go empty,
  re-check its ID against `/watch/providers/movie?watch_region=US`.

## Rating sync (production)

Scores come from OMDb (1,000 requests/day on the free key), looked up by
IMDb id and stored in Supabase's `movie_night_scores`. The critic score
(`critic`) is Metacritic's Metascore: OMDb stopped sending Rotten Tomatoes
scores on 23 Nov 2026. The audience score is IMDb's rating ×10. Both still
drive sorting, filters and the Rewind ranking. The 🍅 and 🍿 on cards are
different numbers: Rotten Tomatoes' Tomatometer and Popcornmeter from
`movie_night_rt` (see *Rotten Tomatoes scores* below), which `/api/scores`
adds to each film's entry as `rt` (`null` for "no score"). A card for a film
the startup load has no answer for asks `/api/rt`, which may look it up on the
spot; a film left out is asked about again two seconds later, four requests a
session at most. A film with no Rotten Tomatoes score shows
no scores on its card, with no fallback to the other two.

- On demand: `/api/omdb?ids=…` (batched, up to 25 films) and
  `/api/recommendations` check the table first and only ask OMDb about
  films it doesn't have. If OMDb's daily limit is reached, the films left
  over are queued (`fetched_at` null) instead of being stored as unrated.
- Nightly: the `ratings-sync` Vercel Schedule runs the private
  `api/cron/ratings-sync` function at 09:17 UTC (Hobby adds up to 15 min of
  jitter). Run it now from the project's **Schedules** page (Run Schedule)
  or with `vercel schedules invoke ratings-sync`. It first rates this year's
  films with 150+ TMDB votes that aren't in the table yet (Rewind's current
  year), then re-checks queued films and films whose scores (or "no rating"
  answer) are over a week old and still settling: released in the last 90 days
  or not out yet (`api/_lib/scoreFreshness.ts`; a row with no `released` date yet
  goes by its year, this year or last; one with neither, usually a film not out
  yet, is re-read weekly until TMDB dates it). After that a film's scores are never re-read.
  It spends at most
  `OMDB_SYNC_BUDGET` requests (default 950, leaving 50 for lookups in the app) and stopping at the limit.
  Whatever budget is left goes to a **backfill**: films not yet in the table,
  from TMDB's discover list (most popular first, at least 50 TMDB votes), starting
  with 2025 and moving back a year each time one is exhausted, down to 1950.
  Progress is kept in `movie_night_backfill`; delete its row to start over.
- **Rewind lists**, at the end of the same run, using TMDB only: for this
  year and up to 30 past years the backfill has passed, once every feature
  film (60+ minutes) from that year with 150+ TMDB votes (every year, the
  same floor) has an OMDb answer, the year's top 100 is saved to
  `movie_night_rewind_years`. A year that isn't ready queues its unrated films
  (pending rows in `movie_night_scores`), so the next sync rates them; the
  backfill can miss a few, since popularity shifts while it pages a year.
  A year's **pool** is its 300 best films by a blend of audience score (TMDB and
  IMDb, shrunk towards a typical score when votes are few), critic score and
  how many people voted (`rewindScore` in `api/_lib/rewind.ts`; its critic
  weight fades with how many of the year's films have a critic score). The
  pool decides whose Rotten Tomatoes scores get looked up. The **list** is the
  pool's films that have a Tomatometer, best first by `rtScore`: the average of
  the raw Tomatometer and Popcornmeter (if it has one), each pulled toward a typical
  score (84 and 81) by how few people stand behind it (a Tomatometer counts as
  much as 25 reviews of the typical score, a Popcornmeter as 100 ratings; "Fewer than
  50 Ratings", or a page not read for counts yet, counts as 25, and a Tomatometer whose page hasn't been read for counts is
  taken at the typical score). Ties go to the film with more TMDB votes. A film with no
  critic score isn't listed, however many people rated it; it stays in the pool and is listed once it has one. A rebuild that
  would save an empty list over an existing one waits for tomorrow instead.
  (Local dev, with no Rotten Tomatoes scores, ranks live by the blend.) A year is the one in TMDB's
  primary release date. Past years are saved once; this year is rebuilt weekly
  (`refresh_after`). Each row records the ranking that built it
  (`ranking_version`): after changing the ranking, bump
  `REWIND_RANKING_VERSION` and the nightly run rebuilds older years, up to 30 a
  night while its time lasts (the log's `outOfTime` lists the years left for tomorrow), serving the old list until the new one is saved. Delete a year's row
  to rebuild it from scratch.
  Each row also keeps the rest of the year's pool (`contenders`: films with no critic score
  yet, and any below the top 100), so the Rotten Tomatoes sync looks them up too, and whether Rotten Tomatoes had
  answered (a page found and read for its counts, or none) for all of the year's pool of 300 when it was
  ranked (`rt_settled`). A past year that hadn't re-ranks once it has, up to
  30 a night (`yearsReadyToSettle` in `api/_lib/rewind.ts`), so a film just outside
  the list can climb in once its scores are known; then it stays as it is.
  A miss that came with an error isn't an answer, so a film whose look keeps
  failing holds its year back; it is retried daily, and `manual_path` fixes it
  (see *Finding the page* below).
- **`/api/rewind`** serves those lists to the app (`?year=2019` for one
  year; 404 `{ locked: true }` until a year is saved). In local dev, with no
  Supabase, it ranks this year and the five before it live from TMDB.
- **Watchlist alerts**, last in the same run: every watchlist film's US
  availability is checked against the household's services and the rental
  stores (one TMDB call each, no OMDb). A film never checked before is just
  recorded; one that was not watchable last time and is now gets a row in
  `movie_night_alerts` (kind `available`). One that was watchable and is gone
  from every service and rental on two nights in a row gets a kind `left` row
  ("Just left"); `movie_night_watch_availability.missed` counts the nights, so
  one flicker in TMDB's data alerts no one (migration
  `20261221030423_alerts_just_left.sql` adds `missed` and `kind`). `/api/alerts?profile=…` serves a profile's alerts from
  the last 30 days for films still listed and unwatched; POST clears them for
  that profile. Local dev has no alerts.
- **Plex libraries**, after alerts in the same run (the last 45 seconds): for
  the household's Plex sign-in, every server shared with it (and its own) is
  asked for its movie libraries, and each film with a TMDB id is copied to
  `movie_night_plex_films`. A server that doesn't answer keeps yesterday's
  films, which the app shows as "may be unavailable"; a server no longer shared
  loses them. Plex rejecting the sign-in marks it expired (Settings shows
  Reconnect). Opening Settings re-syncs too, at most every 10 minutes.

## Rotten Tomatoes scores

Rotten Tomatoes has no API, so the nightly run reads each film's public page
(`api/_lib/rottenTomatoes.ts`) and keeps the Tomatometer, Popcornmeter,
Rotten Tomatoes' own POSITIVE/NEGATIVE call for each, and the Certified Fresh
and Verified Hot flags in `movie_night_rt`. It runs after Rewind, before alerts
(the last 60 seconds before them), over the household's films first (the
watchlist's, then history's, with release dates from `movie_night_scores`), then the films in the saved Rewind lists,
newest year first, then every year's contenders (ranks 101-300), newest year first, then, while the night has room, every other film in
`movie_night_scores` that has a year, newest first (read 500 at a time, at most
20 reads a night; their titles come from TMDB), at most `RT_SYNC_LIMIT` films a run (default 600, three at a
time with a short pause). Found pages are re-read weekly until 90 days after the
film's release, then never (the same rule as OMDb's, `api/_lib/scoreFreshness.ts`).

- **Finding the page**: `m/<title>` first, then `m/<title>_<year>`, accepting
  a page only if its release year is within one of TMDB's. If neither works,
  Wikidata (Rotten Tomatoes id P1258, looked up by TMDB id P4947).
- **A film no page matched** keeps a row with `status = 'not_found'`, retried
  after 30 days, or after a day when the look hit an error (`last_error` set,
  say Wikidata was down). To fix one by hand, set `manual_path` on its row (a path like
  `m/the_godfather` or the full URL); the next run reads that page first and
  skips the year check. Find the misses with:
  `select tmdb_id, last_error, attempts, checked_at from movie_night_rt where status = 'not_found' order by checked_at;`
  The nightly log line `rotten-tomatoes` summarises each run (checked, found,
  notFound, blocked, due, stoppedBy).
- **If Rotten Tomatoes refuses us** (403, 429 or 503), the run stops for the
  night, the film is marked `blocked`, and it is retried the next day.
- A film already found keeps its scores when a later look misses or is refused.
- **Counts**: each found page also gives how many critic reviews stand behind the
  Tomatometer (`critic_review_count`) and how many verified audience ratings behind the
  Popcornmeter (`audience_rating_count`; the page says "25,000+", so it is that floor).
  Rewind's ranking weighs each score by its count. Pages saved before counts were read
  have `counts_read = false`; the nightly run re-reads each of those once, however old.
  The browser never sees the counts.
- **On demand**: `/api/rt?ids=…` (up to 25 films) answers from the table and
  looks up, right then, films it has never seen and misses that are due again:
  at most 8 a request, for up to 4 seconds, four at a time, with their titles
  from TMDB, giving up on any page after 3 seconds. Each film maps to its
  scores, or `null` for no Rotten Tomatoes score; a film left out has no answer
  yet (a miss that came with an error included). Without `TMDB_TOKEN` only the
  table answers. A refusal there isn't saved; the
  nightly run decides when to go back.
- **Recommendations**: `/api/recommendations` answers from the table, then, once
  the list is sent (Vercel's `waitUntil`), looks up at most 5 of the unanswered
  candidates that missed it (cards on the list ask `/api/rt` themselves) under
  the same 4-second deadline, best first by the scores already known
  (`RECOMMENDATION_RT_LOOKUPS` in `api/_lib/lookups.ts`).
  A list still missing some films' Rotten Tomatoes answers is cached at the CDN
  for an hour (`PARTIAL_LIST_CACHE`) instead of a day.
  When the cast gives fewer than 30 films, up to 40 of TMDB's recommendations
  for the film are scored too. If TMDB doesn't answer, the list goes out without
  them (or with the half it got) and is cached for an hour.

## Plex

Settings → **Shared with us** → Connect opens Plex's own sign-in page (a PIN
sign-in, so Movie Night never sees the password). The token is kept in
`movie_night_plex_account`, sealed with AES-256-GCM under `PLEX_TOKEN_KEY`;
the browser only ever gets the connection state and app.plex.tv links for
films. Disconnect can be undone from the toast; an hour later the nightly run
deletes the token and the library copy. `/api/plex` (GET `?ids=…`, POST
`{ action }`) is in `api/_lib/plex.ts`. Without `PLEX_TOKEN_KEY` or Supabase
(local dev included), the section is hidden.

`PLEX_TOKEN_KEY` is 32 random bytes, base64: `openssl rand -base64 32`.
Changing it makes the saved token unreadable, so connect Plex again after.

Vercel env vars: `OMDB_SYNC_BUDGET` (optional, default 950), `RT_SYNC_LIMIT`
(optional, default 600), `PLEX_TOKEN_KEY`
(sensitive; production and preview, see *Plex* above). The function
has no public URL, so it needs no `CRON_SECRET`. Apply
`supabase/migrations/20261123075242_score_sync.sql` and
`supabase/migrations/20261124020817_rewind_years.sql` and
`supabase/migrations/20261124023738_watchlist_alerts.sql` and
`supabase/migrations/20261124024916_clear_alerts_function.sql` and
`supabase/migrations/20261124025931_rewind_former_ids.sql` and
`supabase/migrations/20261125120333_rewind_ranking_version.sql` and
`supabase/migrations/20261208132400_store_revision.sql` and
`supabase/migrations/20261218114155_plex.sql` and
`supabase/migrations/20261219010350_rotten_tomatoes.sql` and
`supabase/migrations/20261220003514_score_release_date.sql` and
`supabase/migrations/20261220010224_rewind_contenders.sql` and
`supabase/migrations/20261220115139_rt_review_counts.sql` before deploying.
`20261220003514_score_release_date.sql` adds `movie_night_scores.released`, which the
nightly sync reads and writes: without it the sync's score reads fail.
`20261220010224_rewind_contenders.sql` adds `contenders` and `rt_settled` to
`movie_night_rewind_years`, which the Rewind step and the Rotten Tomatoes sync read
and write: without them the Rewind step fails, and the nightly run stops there,
so Rotten Tomatoes, alerts and Plex are skipped too.
`20261220115139_rt_review_counts.sql` adds `critic_review_count`, `audience_rating_count` and
`counts_read` to `movie_night_rt`, which `/api/rt` and the Rotten Tomatoes sync read and write:
without them every Rotten Tomatoes lookup fails.
`20261208132400_store_revision.sql` adds `movie_night_store.revision`, which `/api/store` writes against
(compare-and-swap, retried a few times, then 503): without it every store
write fails.
