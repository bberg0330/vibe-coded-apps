-- Rotten Tomatoes counts: how many critic reviews stand behind the Tomatometer and how many
-- verified audience ratings behind the Popcornmeter (a floor: the page says "25,000+").
-- Rewind weighs each score by its count (api/_lib/rewind.ts). counts_read is false for pages
-- saved before counts were read; the nightly sync reads each of those once more.
alter table public.movie_night_rt
  add column if not exists critic_review_count int,
  add column if not exists audience_rating_count int,
  add column if not exists counts_read boolean not null default false;
