-- Products people added by link, for the owner to review for the library.
-- Holds no user id and only a date, so a row doesn't say who added it. Server-only, like
-- every other table: RLS is on and there are no policies.
create table public.product_suggestions (
  -- Without what followed "?".
  link text primary key check (char_length(link) <= 2100),
  name text not null,
  brand text,
  step text not null check (step in ('cleanse', 'treat', 'moisturise', 'protect', 'other')),
  active_class text check (active_class in ('retinoid', 'aha', 'bha', 'vitamin_c', 'benzoyl_peroxide')),
  -- What the person pasted, when the shop's page couldn't be read.
  ingredients text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  suggested_on date not null default current_date
);
alter table public.product_suggestions enable row level security;
