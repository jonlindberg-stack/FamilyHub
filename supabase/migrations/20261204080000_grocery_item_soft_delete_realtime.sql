-- Represent grocery-item removal as an RLS-protected UPDATE so Realtime can
-- safely synchronize removals without exposing DELETE payloads across families.
-- Historical rows remain intact, and deleted products can later be re-added.

begin;

alter table public.grocery_items
  add column deleted_at timestamptz;

do $$
declare
  duplicate_row record;
begin
  select
    gi.list_id,
    translate(
      lower(btrim(regexp_replace(
        gi.name,
        '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
        ' ',
        'g'
      ))),
      U&'\00E5\00E4\00F6',
      'aao'
    ) as normalized_name,
    count(*) as duplicate_count
  into duplicate_row
  from public.grocery_items as gi
  where gi.deleted_at is null
  group by
    gi.list_id,
    translate(
      lower(btrim(regexp_replace(
        gi.name,
        '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
        ' ',
        'g'
      ))),
      U&'\00E5\00E4\00F6',
      'aao'
    )
  having count(*) > 1
  order by gi.list_id, normalized_name
  limit 1;

  if found then
    raise exception
      'Active normalized grocery-name duplicates exist for list %, key %, rows %. No rows were changed.',
      duplicate_row.list_id,
      duplicate_row.normalized_name,
      duplicate_row.duplicate_count;
  end if;
end;
$$;

drop index public.grocery_items_list_normalized_name_idx;

create unique index grocery_items_list_normalized_name_idx
  on public.grocery_items (
    list_id,
    translate(
      lower(btrim(regexp_replace(
        name,
        '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
        ' ',
        'g'
      ))),
      U&'\00E5\00E4\00F6',
      'aao'
    )
  )
  where deleted_at is null;

grant update (deleted_at) on public.grocery_items to authenticated;

-- Client removals must use deleted_at; privileged/service-role operations are
-- unaffected because these privileges target only the authenticated role.
revoke delete on table public.grocery_items from authenticated;
drop policy grocery_items_delete_member on public.grocery_items;

-- Discover the one-time creation of a family list while clients are on other
-- pages. The app listens only while that family does not yet have a list.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'grocery_lists'
  ) then
    execute 'alter publication supabase_realtime add table public.grocery_lists';
  end if;
end;
$$;

commit;
