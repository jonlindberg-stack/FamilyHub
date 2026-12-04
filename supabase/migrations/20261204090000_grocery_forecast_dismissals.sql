-- Store family-wide forecast dismissals separately from list rows and purchase history.

begin;

create table public.grocery_forecast_dismissals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  product_name text not null
    check (length(btrim(product_name)) between 1 and 200),
  normalized_product_key text generated always as (
    translate(
      lower(btrim(regexp_replace(
        product_name,
        '[\u0009-\u000D\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
        ' ',
        'g'
      ))),
      U&'\00E5\00E4\00F6',
      'aao'
    )
  ) stored,
  dismissed_after_purchase_at timestamptz not null,
  constraint grocery_forecast_dismissals_normalized_key_nonempty
    check (length(normalized_product_key) > 0),
  constraint grocery_forecast_dismissals_family_product_key
    unique (family_id, normalized_product_key)
);

-- The unique constraint creates the family/product lookup index used by UPSERT.

alter table public.grocery_forecast_dismissals enable row level security;

revoke all on public.grocery_forecast_dismissals from public, anon, authenticated;
grant select on public.grocery_forecast_dismissals to authenticated;
grant insert (family_id, product_name, dismissed_after_purchase_at)
  on public.grocery_forecast_dismissals to authenticated;
grant update (dismissed_after_purchase_at)
  on public.grocery_forecast_dismissals to authenticated;

create policy grocery_forecast_dismissals_select_family
  on public.grocery_forecast_dismissals
  for select to authenticated
  using ((select familyhub_private.is_family_member(family_id)));

create policy grocery_forecast_dismissals_insert_family
  on public.grocery_forecast_dismissals
  for insert to authenticated
  with check ((select familyhub_private.is_family_member(family_id)));

create policy grocery_forecast_dismissals_update_family
  on public.grocery_forecast_dismissals
  for update to authenticated
  using ((select familyhub_private.is_family_member(family_id)))
  with check ((select familyhub_private.is_family_member(family_id)));

-- Keep the UPSERT atomic while making family_id immutable on conflicts.
create function public.upsert_grocery_forecast_dismissal(
  p_family_id uuid,
  p_product_name text,
  p_dismissed_after_purchase_at timestamptz
)
returns setof public.grocery_forecast_dismissals
language sql
security invoker
set search_path = ''
as $$
  insert into public.grocery_forecast_dismissals (
    family_id,
    product_name,
    dismissed_after_purchase_at
  )
  values (
    p_family_id,
    p_product_name,
    p_dismissed_after_purchase_at
  )
  on conflict on constraint grocery_forecast_dismissals_family_product_key
  do update set
    dismissed_after_purchase_at = greatest(
      public.grocery_forecast_dismissals.dismissed_after_purchase_at,
      excluded.dismissed_after_purchase_at
    )
  returning *;
$$;

revoke all on function public.upsert_grocery_forecast_dismissal(uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.upsert_grocery_forecast_dismissal(uuid, text, timestamptz)
  to authenticated;

-- Family-filtered Postgres Changes are additionally protected by the SELECT RLS policy.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'grocery_forecast_dismissals'
  ) then
    execute 'alter publication supabase_realtime add table public.grocery_forecast_dismissals';
  end if;
end;
$$;

commit;
