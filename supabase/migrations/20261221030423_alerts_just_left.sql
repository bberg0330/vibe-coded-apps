-- "Just left" alerts: a watchlist film that was watchable and has gone from every service.

-- Nightly checks in a row that found a once-watchable film missing; at 2 it counts as gone.
alter table public.movie_night_watch_availability
  add column if not exists missed smallint not null default 0;

-- 'available' (now watchable, every alert so far) or 'left'.
alter table public.movie_night_alerts
  add column if not exists kind text not null default 'available';
