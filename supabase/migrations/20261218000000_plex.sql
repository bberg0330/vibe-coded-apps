-- Plex as a household service: one Plex sign-in for the household, and a daily
-- copy of which films are in the Plex libraries shared with it.
-- Server-side only, like movie_night_scores: RLS on with no policies.

-- The single household Plex account. token_enc is AES-256-GCM sealed with
-- PLEX_TOKEN_KEY (api/_lib/plex.ts); the database never holds the raw token.
create table if not exists public.movie_night_plex_account (
  id int primary key default 1 check (id = 1),
  token_enc text,
  state text not null default 'disconnected' check (state in ('disconnected', 'connected', 'expired')),
  -- [{ id, name, reachable, libraries }] per shared server at the last sync.
  servers jsonb not null default '[]',
  checked_at timestamp with time zone,
  updated_at timestamp with time zone not null default now()
);
alter table public.movie_night_plex_account enable row level security;

-- Which films each server has. A server that couldn't be reached keeps its rows.
create table if not exists public.movie_night_plex_films (
  tmdb_id int not null,
  server_id text not null,
  rating_key text not null,
  seen_at timestamp with time zone not null,
  primary key (tmdb_id, server_id)
);
create index if not exists movie_night_plex_films_server_idx on public.movie_night_plex_films (server_id, seen_at);
alter table public.movie_night_plex_films enable row level security;
