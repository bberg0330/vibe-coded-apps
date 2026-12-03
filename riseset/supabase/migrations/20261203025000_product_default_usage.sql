-- How a catalogue product is scheduled when first added to a shelf.
-- Pimple patches and similar spot products default to 'as_needed' so they
-- never become a daily step.
alter table public.products add column default_usage text not null default 'auto'
  check (default_usage in ('auto', 'morning', 'night', 'as_needed'));
