-- Keep family-scoped item history for adds and purchases.
-- Purchase rows are written only when a grocery item becomes completed.

begin;

create table public.grocery_item_history (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  grocery_item_id uuid references public.grocery_items (id) on delete set null,
  event_type text not null check (event_type in ('added', 'purchased')),
  product_name text not null
    check (length(btrim(product_name)) between 1 and 200),
  quantity text
    check (quantity is null or length(btrim(quantity)) between 1 and 80),
  occurred_at timestamptz not null default now()
);

-- A list item can create at most one event of each type. This makes trigger
-- retries harmless and keeps a re-check from duplicating a purchase event.
create unique index grocery_item_history_item_event_idx
  on public.grocery_item_history (grocery_item_id, event_type)
  where grocery_item_id is not null;

-- Supports family-scoped history reads and pagination by event date/type.
create index grocery_item_history_family_event_date_idx
  on public.grocery_item_history (family_id, event_type, occurred_at desc);

alter table public.grocery_item_history enable row level security;

revoke all on public.grocery_item_history from public, anon, authenticated;
grant select on public.grocery_item_history to authenticated;

create policy grocery_item_history_select_family
  on public.grocery_item_history
  for select to authenticated
  using ((select familyhub_private.is_family_member(family_id)));

create function familyhub_private.record_grocery_item_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family_id uuid;
begin
  select gl.family_id
    into v_family_id
    from public.grocery_lists as gl
   where gl.id = new.list_id;

  if tg_op = 'INSERT' then
    insert into public.grocery_item_history
      (family_id, grocery_item_id, event_type, product_name, quantity, occurred_at)
    values
      (v_family_id, new.id, 'added', btrim(new.name), nullif(btrim(new.quantity), ''), new.created_at)
    on conflict (grocery_item_id, event_type)
      where grocery_item_id is not null
      do nothing;

    if new.is_completed then
      insert into public.grocery_item_history
        (family_id, grocery_item_id, event_type, product_name, quantity)
      values
        (v_family_id, new.id, 'purchased', btrim(new.name), nullif(btrim(new.quantity), ''))
      on conflict (grocery_item_id, event_type)
        where grocery_item_id is not null
        do nothing;
    end if;

  elsif old.is_completed is distinct from new.is_completed then
    if new.is_completed then
      insert into public.grocery_item_history
        (family_id, grocery_item_id, event_type, product_name, quantity)
      values
        (v_family_id, new.id, 'purchased', btrim(new.name), nullif(btrim(new.quantity), ''))
      on conflict (grocery_item_id, event_type)
        where grocery_item_id is not null
        do nothing;
    else
      -- Unchecking a completed item corrects the purchase event.
      delete from public.grocery_item_history
       where grocery_item_id = new.id
         and event_type = 'purchased';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function familyhub_private.record_grocery_item_history()
  from public, anon, authenticated;

create trigger grocery_item_history_after_insert
  after insert on public.grocery_items
  for each row
  execute function familyhub_private.record_grocery_item_history();

create trigger grocery_item_history_after_completion_change
  after update of is_completed on public.grocery_items
  for each row
  execute function familyhub_private.record_grocery_item_history();

commit;
