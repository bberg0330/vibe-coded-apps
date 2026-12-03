-- Riseset core tables. Server-only: RLS is on and there are no policies, so
-- only the service role (used by riseset/api) can read or write. The API
-- checks the signed-in user's session and scopes every query to user_id.

-- One row per signed-in user: quiz answers, reminders and theme choice.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  skin_type text check (skin_type in ('dry', 'normal', 'combination', 'oily', 'changes')),
  concerns text[] not null default '{}',
  sensitive boolean not null default false,
  pregnant boolean not null default false,
  morning_reminder smallint not null default 450 check (morning_reminder between 0 and 1439),
  evening_reminder smallint not null default 1290 check (evening_reminder between 0 and 1439),
  theme_preference text not null default 'sun' check (theme_preference in ('sun', 'morning', 'night')),
  time_zone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The shared product catalogue (hand-picked seed list).
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brand text not null,
  step text not null check (step in ('cleanse', 'treat', 'moisturise', 'protect', 'other')),
  -- Strong actives the routine engine keeps apart; null for everyday products.
  active_class text check (active_class in ('retinoid', 'aha', 'bha', 'vitamin_c', 'benzoyl_peroxide')),
  key_ingredients text[] not null default '{}',
  k_beauty boolean not null default false,
  barcode text unique,
  created_at timestamptz not null default now(),
  unique (brand, name)
);

-- What a user owns: a catalogue product, or one they added by name.
create table public.shelf_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id uuid references public.products (id) on delete restrict,
  custom_name text,
  custom_brand text,
  custom_step text check (custom_step in ('cleanse', 'treat', 'moisturise', 'protect', 'other')),
  custom_active_class text check (custom_active_class in ('retinoid', 'aha', 'bha', 'vitamin_c', 'benzoyl_peroxide')),
  -- 'auto' lets the engine schedule it; 'as_needed' never joins the routine on its own.
  usage text not null default 'auto' check (usage in ('auto', 'morning', 'night', 'as_needed')),
  in_use boolean not null default true,
  added_at timestamptz not null default now(),
  check (product_id is not null or (custom_name is not null and custom_step is not null))
);
create index shelf_items_user_idx on public.shelf_items (user_id);

-- The planned week: one row per user per night.
create table public.schedule_nights (
  user_id uuid not null references auth.users (id) on delete cascade,
  night date not null,
  kind text not null check (kind in ('active', 'recovery')),
  active_item_id uuid references public.shelf_items (id) on delete set null,
  -- Why the engine chose this night (shown in the Why card).
  reason text not null default '',
  primary key (user_id, night)
);

-- Ticked-off steps; the retention metric counts days with any row here.
create table public.step_checks (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  routine text not null check (routine in ('morning', 'night')),
  shelf_item_id uuid not null references public.shelf_items (id) on delete cascade,
  checked_at timestamptz not null default now(),
  primary key (user_id, day, routine, shelf_item_id)
);

-- "How does your skin feel?" answers from the Adjust flow.
create table public.skin_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  feeling text not null check (feeling in ('tight', 'red', 'breakout', 'fine')),
  created_at timestamptz not null default now()
);
create index skin_checkins_user_idx on public.skin_checkins (user_id, created_at desc);

-- Tester feedback: free notes plus the week 1 / week 4 check-ins.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('note', 'week1', 'week4')),
  body text not null default '',
  would_miss text check (would_miss in ('very', 'somewhat', 'not')),
  created_at timestamptz not null default now()
);

-- Web-push subscriptions, one per device.
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.shelf_items enable row level security;
alter table public.schedule_nights enable row level security;
alter table public.step_checks enable row level security;
alter table public.skin_checkins enable row level security;
alter table public.feedback enable row level security;
alter table public.push_subscriptions enable row level security;

create function public.riseset_touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.riseset_touch_updated_at() from public, anon, authenticated;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.riseset_touch_updated_at();
