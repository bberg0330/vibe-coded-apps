-- Cover the foreign keys the Supabase performance advisor flagged.
create index feedback_user_idx on public.feedback (user_id);
create index schedule_nights_active_item_idx on public.schedule_nights (active_item_id);
create index shelf_items_product_idx on public.shelf_items (product_id);
create index step_checks_shelf_item_idx on public.step_checks (shelf_item_id);
