-- Optimistic concurrency for movie_night_store. `version` is the store's
-- schema version (CURRENT_STORE_VERSION) and never changes on write, so it
-- can't detect a concurrent update. `revision` goes up by one on every
-- update; api/store.ts only writes back if it is still the value it read.
alter table public.movie_night_store
  add column if not exists revision bigint not null default 0;

create or replace function public.movie_night_store_bump_revision()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.revision = old.revision + 1;
  return new;
end;
$$;

drop trigger if exists bump_movie_night_store_revision on public.movie_night_store;
create trigger bump_movie_night_store_revision
  before update on public.movie_night_store
  for each row
  execute function public.movie_night_store_bump_revision();

-- Only the trigger calls it; nobody else may.
revoke all on function public.movie_night_store_bump_revision() from public, anon, authenticated;
