-- Date each shelf item's time in the plan, so adding, swapping or retiring a
-- product never rewrites past nights. Null started_on means always.
alter table public.shelf_items
  add column started_on date,
  add column retired_on date,
  -- Recent earlier spells: [{"from": date|null, "until": date, "usage": text}].
  add column earlier_use jsonb not null default '[]' check (jsonb_typeof(earlier_use) = 'array');

-- 'not_scheduled': kept on the shelf, but out of the week until the user says so.
alter table public.shelf_items drop constraint shelf_items_usage_check;
alter table public.shelf_items add constraint shelf_items_usage_check
  check (usage in ('auto', 'morning', 'night', 'as_needed', 'not_scheduled'));

-- Adds (p_item_id null) or changes one shelf item and retires the ones it
-- replaces, all or nothing. Returns the item's id, or null if the user has no
-- such item. Only the API's service role may call it.
create function public.riseset_save_shelf_item(
  p_user_id uuid, p_item_id uuid, p_fields jsonb, p_retire uuid[], p_retire_on date
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_retired integer;
begin
  if p_item_id is null then
    insert into public.shelf_items
      (user_id, product_id, custom_name, custom_brand, custom_step, custom_active_class, usage, started_on)
    values (
      p_user_id, (p_fields->>'product_id')::uuid, p_fields->>'custom_name', p_fields->>'custom_brand',
      p_fields->>'custom_step', p_fields->>'custom_active_class', coalesce(p_fields->>'usage', 'auto'),
      (p_fields->>'started_on')::date
    )
    returning id into v_id;
  else
    update public.shelf_items set
      usage = case when p_fields ? 'usage' then p_fields->>'usage' else usage end,
      in_use = case when p_fields ? 'in_use' then (p_fields->>'in_use')::boolean else in_use end,
      started_on = case when p_fields ? 'started_on' then (p_fields->>'started_on')::date else started_on end,
      retired_on = case when p_fields ? 'retired_on' then (p_fields->>'retired_on')::date else retired_on end,
      earlier_use = case when p_fields ? 'earlier_use' then p_fields->'earlier_use' else earlier_use end
    where user_id = p_user_id and id = p_item_id
    returning id into v_id;
    if v_id is null then
      return null;
    end if;
  end if;

  if cardinality(p_retire) > 0 then
    update public.shelf_items set in_use = false, retired_on = p_retire_on
    where user_id = p_user_id and id = any (p_retire) and id <> v_id and in_use;
    get diagnostics v_retired = row_count;
    if v_retired <> cardinality(p_retire) then
      raise exception 'riseset_save_shelf_item: not every item to retire is in use';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.riseset_save_shelf_item(uuid, uuid, jsonb, uuid[], date) from public, anon, authenticated;
grant execute on function public.riseset_save_shelf_item(uuid, uuid, jsonb, uuid[], date) to service_role;
