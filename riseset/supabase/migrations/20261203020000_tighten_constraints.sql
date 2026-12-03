-- Tighten the core tables after review (tables are empty, so this is safe).

-- Shelf items are retired with in_use = false, never deleted, so check-off
-- history (the retention metric) survives. Child rows must belong to the
-- same user as the shelf item they point at.
alter table public.shelf_items add constraint shelf_items_user_id_id_key unique (user_id, id);

alter table public.step_checks drop constraint step_checks_shelf_item_id_fkey;
alter table public.step_checks add constraint step_checks_shelf_item_fkey
  foreign key (user_id, shelf_item_id) references public.shelf_items (user_id, id) on delete restrict;

alter table public.schedule_nights drop constraint schedule_nights_active_item_id_fkey;
alter table public.schedule_nights add constraint schedule_nights_active_item_fkey
  foreign key (user_id, active_item_id) references public.shelf_items (user_id, id) on delete restrict;
drop index public.schedule_nights_active_item_idx;
create index schedule_nights_active_item_idx on public.schedule_nights (user_id, active_item_id);
drop index public.step_checks_shelf_item_idx;
create index step_checks_shelf_item_idx on public.step_checks (user_id, shelf_item_id);

-- A shelf item is either a catalogue product or a custom one, never both.
alter table public.shelf_items drop constraint shelf_items_check;
alter table public.shelf_items add constraint shelf_items_catalogue_xor_custom check (
  (product_id is not null and custom_name is null and custom_brand is null and custom_step is null and custom_active_class is null)
  or (product_id is null and custom_name is not null and custom_step is not null)
);

-- Concerns come from the quiz's fixed list.
alter table public.profiles add constraint profiles_concerns_known check (
  concerns <@ array['breakouts', 'texture', 'dark_spots', 'redness', 'dryness', 'oiliness', 'fine_lines', 'pores']::text[]
);

-- Reminders are minutes in the user's own day, so the time zone is required.
update public.profiles set time_zone = 'UTC' where time_zone is null;
alter table public.profiles alter column time_zone set default 'UTC';
alter table public.profiles alter column time_zone set not null;

-- Week 1 / week 4 check-ins always answer "would you miss Riseset", once each.
alter table public.feedback add constraint feedback_checkin_answered check (
  (kind in ('week1', 'week4')) = (would_miss is not null)
);
create unique index feedback_one_checkin_per_week on public.feedback (user_id, kind) where kind in ('week1', 'week4');

-- Skin check-ins record the user's local day, like step checks.
alter table public.skin_checkins add column day date not null default current_date;
