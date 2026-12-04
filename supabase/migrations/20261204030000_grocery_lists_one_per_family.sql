-- Enforce one shared grocery list per family.

begin;

create unique index grocery_lists_one_per_family_idx
  on public.grocery_lists (family_id);

commit;
