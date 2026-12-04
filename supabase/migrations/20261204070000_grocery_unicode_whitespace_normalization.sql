-- Extend grocery-name uniqueness to the Unicode White_Space characters handled
-- by the client. The duplicate check is read-only and runs before the old index
-- is replaced; this migration never changes grocery item rows.

begin;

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
      'Unicode-normalized grocery-name duplicates exist for list %, key %, rows %. No rows were changed.',
      duplicate_row.list_id,
      duplicate_row.normalized_name,
      duplicate_row.duplicate_count;
  end if;
end;
$$;

drop index if exists public.grocery_items_list_normalized_name_idx;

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
  );

commit;
