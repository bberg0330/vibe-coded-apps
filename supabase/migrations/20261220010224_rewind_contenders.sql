-- Rewind: the films just below each year's top 100 (ranks 101-300), so the
-- nightly run looks up their Rotten Tomatoes scores too, and whether Rotten
-- Tomatoes had answered for all of a year's top 300 when it was ranked. A past
-- year that hadn't re-ranks once it has (api/_lib/rewind.ts, settledYears).
-- Existing rows are rebuilt by the REWIND_RANKING_VERSION bump that ships with this.
alter table public.movie_night_rewind_years
  add column if not exists contenders jsonb not null default '[]'::jsonb,
  add column if not exists rt_settled boolean not null default false;
