-- Each film's release date (from TMDB), so the nightly syncs stop re-reading its
-- scores once they've settled, 90 days after release (api/_lib/scoreFreshness.ts).
-- Null until the film's next lookup saves one; until then its year decides.
alter table public.movie_night_scores add column if not exists released date;
