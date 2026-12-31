-- Rotten Tomatoes scores, fetched from each film's public page by the nightly
-- sync (api/_lib/rottenTomatoes.ts). One row per film, whatever the outcome, so
-- a film we couldn't find is a visible row someone can fix, not a silent gap.
-- Server-side only, like movie_night_scores: RLS on with no policies.
create table if not exists public.movie_night_rt (
  tmdb_id int primary key,
  -- 'found': page read (scores may still be empty for an unreleased film).
  -- 'not_found': no page matched. 'blocked': Rotten Tomatoes refused us; retried next day.
  status text not null check (status in ('found', 'not_found', 'blocked')),
  -- Page path on rottentomatoes.com, e.g. m/the_godfather.
  rt_path text,
  tomatometer int check (tomatometer between 0 and 100),
  popcornmeter int check (popcornmeter between 0 and 100),
  -- Rotten Tomatoes' own POSITIVE / NEGATIVE call, which picks the fresh/rotten and positive/spilled marks.
  critics_sentiment text,
  audience_sentiment text,
  certified_fresh boolean not null default false,
  verified_hot boolean not null default false,
  -- How the page was found: direct (title slug), wikidata, search or manual.
  found_by text check (found_by in ('direct', 'wikidata', 'search', 'manual')),
  -- Set by hand (a path or full URL) to fix a miss; the next run tries it first.
  manual_path text,
  attempts int not null default 0,
  last_error text,
  checked_at timestamp with time zone not null default now()
);

create index if not exists movie_night_rt_status_idx on public.movie_night_rt (status, checked_at);
alter table public.movie_night_rt enable row level security;
