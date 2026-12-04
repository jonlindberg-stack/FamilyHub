-- Align the database uniqueness key with the client normalization order.
-- Lowercase first, then map Swedish å/ä to a and ö to o.
-- Whitespace normalization collapses ASCII whitespace and trims the result.

begin;

do $$
declare
  duplicate_row record;
begin
  select
    gi.list_id,
    translate(
      lower(btrim(regexp_replace(gi.name, '[ \t\n\r\f\v]+', ' ', 'g'))),
      'åäö',
      'aao'
    ) as normalized_name,
    count(*) as duplicate_count
  into duplicate_row
  from public.grocery_items as gi
  group by
    gi.list_id,
    translate(
      lower(btrim(regexp_replace(gi.name, '[ \t\n\r\f\v]+', ' ', 'g'))),
      'åäö',
      'aao'
    )
  having count(*) > 1
  order by gi.list_id, normalized_name
  limit 1;

  if found then
    raise exception
      'Normalized grocery-name duplicates exist for list %, key %, rows %. No rows were changed.',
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
      lower(btrim(regexp_replace(name, '[ \t\n\r\f\v]+', ' ', 'g'))),
      'åäö',
      'aao'
    )
  );

commit;
