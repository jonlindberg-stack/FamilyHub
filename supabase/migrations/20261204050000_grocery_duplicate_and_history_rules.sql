-- Remove the confirmed duplicate tomato item, then enforce one normalized
-- product row per list and allow repeat purchase history events.

begin;

-- Preserve the removed item's event snapshots. The FK is ON DELETE SET NULL,
-- but clear the references explicitly before deleting the row.
do $$
declare
  v_keep public.grocery_items%rowtype;
  v_remove public.grocery_items%rowtype;
  v_keep_key text;
  v_remove_key text;
begin
  select gi.*
    into v_keep
    from public.grocery_items as gi
   where gi.id = '71ed017e-9df4-4d27-a5ed-bcc1db9d8f22'::uuid
   for update;

  if not found then
    raise exception 'Expected older Tomat grocery item % was not found',
      '71ed017e-9df4-4d27-a5ed-bcc1db9d8f22';
  end if;

  select gi.*
    into v_remove
    from public.grocery_items as gi
   where gi.id = 'f5241381-6280-4107-bef9-574cfc2cb564'::uuid
   for update;

  if not found then
    raise exception 'Expected newer duplicate Tomat grocery item % was not found',
      'f5241381-6280-4107-bef9-574cfc2cb564';
  end if;

  v_keep_key := lower(translate(
    btrim(regexp_replace(v_keep.name, '[[:space:]]+', ' ', 'g')),
    'åäö', 'aao'
  ));
  v_remove_key := lower(translate(
    btrim(regexp_replace(v_remove.name, '[[:space:]]+', ' ', 'g')),
    'åäö', 'aao'
  ));

  if v_keep.list_id <> v_remove.list_id or v_keep_key <> v_remove_key then
    raise exception 'The supplied grocery item IDs are not normalized duplicates in the same list';
  end if;

  if v_remove.created_at <= v_keep.created_at then
    raise exception 'The grocery item selected for removal is not newer than the item to keep';
  end if;

  update public.grocery_item_history
     set grocery_item_id = null
   where grocery_item_id = v_remove.id;

  delete from public.grocery_items
   where id = v_remove.id;
end;
$$;

-- Replace the former one-event-per-item/type index. Added remains unique per
-- item, while purchased events can repeat over time.
drop index public.grocery_item_history_item_event_idx;

create unique index grocery_item_history_added_item_unique_idx
  on public.grocery_item_history (grocery_item_id)
  where grocery_item_id is not null
    and event_type = 'added';

-- Prevent duplicate products for a list regardless of completion state.
-- If any other normalized duplicates exist, this statement fails and rolls
-- back the entire migration, including the targeted cleanup above.
create unique index grocery_items_list_normalized_name_idx
  on public.grocery_items (
    list_id,
    lower(translate(
      btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g')),
      'åäö', 'aao'
    ))
  );

create or replace function familyhub_private.record_grocery_item_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
  v_quantity text;
begin
  select gl.family_id
    into v_family_id
    from public.grocery_lists as gl
   where gl.id = new.list_id;

  v_quantity := nullif(btrim(new.quantity), '');

  if tg_op = 'INSERT' then
    insert into public.grocery_item_history
      (family_id, grocery_item_id, event_type, product_name, quantity, occurred_at)
    values
      (v_family_id, new.id, 'added', btrim(new.name), v_quantity, new.created_at)
    on conflict (grocery_item_id)
      where grocery_item_id is not null and event_type = 'added'
      do nothing;

    if new.is_completed then
      insert into public.grocery_item_history
        (family_id, grocery_item_id, event_type, product_name, quantity)
      values
        (v_family_id, new.id, 'purchased', btrim(new.name), v_quantity);
    end if;

  elsif old.is_completed is false and new.is_completed is true then
    insert into public.grocery_item_history
      (family_id, grocery_item_id, event_type, product_name, quantity)
    values
      (v_family_id, new.id, 'purchased', btrim(new.name), v_quantity);
  end if;

  return new;
end;
$$;

revoke all on function familyhub_private.record_grocery_item_history()
  from public, anon, authenticated;

commit;
