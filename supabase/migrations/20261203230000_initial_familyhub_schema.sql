-- Initial FamilyHub schema.
-- Apply only to a development Supabase project after review; this file is not
-- executed by the application or build process.

begin;

-- Keep policy helpers out of Supabase's normally exposed public API schema.
-- This schema must remain absent from the project's PostgREST exposed schemas.
create schema familyhub_private;
revoke all on schema familyhub_private from public, anon, authenticated;
grant usage on schema familyhub_private to authenticated;
revoke create on schema familyhub_private from public, anon, authenticated;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  constraint family_members_family_user_key unique (family_id, user_id)
);

create table public.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.grocery_lists (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  quantity text check (quantity is null or length(btrim(quantity)) between 1 and 80),
  is_completed boolean not null default false,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index family_members_user_id_idx on public.family_members (user_id);
create index grocery_lists_family_created_idx on public.grocery_lists (family_id, created_at desc);
create index grocery_items_list_created_idx on public.grocery_items (list_id, created_at desc);
create index grocery_items_added_by_idx on public.grocery_items (added_by) where added_by is not null;

-- Identifies family-delete cascades to the invariant trigger without relying on
-- trigger nesting depth or parent-row visibility during FK action execution.
create table familyhub_private.family_deletion_markers (
  transaction_id bigint not null,
  family_id uuid not null,
  primary key (transaction_id, family_id)
);
revoke all on table familyhub_private.family_deletion_markers from public, anon, authenticated;

-- These SECURITY DEFINER helpers inspect membership without invoking the
-- family_members RLS policy again. Their search path is empty and every object
-- reference is schema-qualified to prevent search-path substitution attacks.
create function familyhub_private.is_family_member(target_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.family_members as fm
    where fm.family_id = target_family_id
      and fm.user_id = (select auth.uid())
  );
$$;

create function familyhub_private.is_family_admin(target_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.family_members as fm
    where fm.family_id = target_family_id
      and fm.user_id = (select auth.uid())
      and fm.role = 'admin'
  );
$$;

create function familyhub_private.shares_family_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.family_members as mine
    join public.family_members as theirs
      on theirs.family_id = mine.family_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = target_user_id
  );
$$;

create function familyhub_private.is_grocery_list_member(target_list_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select exists (
    select 1
    from public.grocery_lists as gl
    join public.family_members as fm
      on fm.family_id = gl.family_id
    where gl.id = target_list_id
      and fm.user_id = (select auth.uid())
  );
$$;

-- Serialize administrator removals per family. Statement-level assertions
-- inspect the final state, so bulk changes cannot remove every admin while a
-- row-level check still sees another not-yet-processed administrator.
create function familyhub_private.lock_admin_removal()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
begin
  if old.role <> 'admin'
    or (tg_op = 'UPDATE' and new.role = 'admin' and new.family_id = old.family_id) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if exists (
    select 1
    from familyhub_private.family_deletion_markers as marker
    where marker.transaction_id = pg_catalog.txid_current()
      and marker.family_id = old.family_id
  ) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(old.family_id::text, 684731)
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function familyhub_private.assert_admin_after_delete()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
begin
  if exists (
    select 1
    from (select distinct family_id from deleted_members where role = 'admin') as affected
    where not exists (
      select 1
      from familyhub_private.family_deletion_markers as marker
      where marker.transaction_id = pg_catalog.txid_current()
        and marker.family_id = affected.family_id
    )
    and not exists (
      select 1
      from public.family_members as remaining
      where remaining.family_id = affected.family_id
        and remaining.role = 'admin'
    )
  ) then
    raise exception 'A family must retain at least one administrator.'
      using errcode = '23514';
  end if;
  return null;
end;
$$;

create function familyhub_private.mark_family_deletion()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
begin
  insert into familyhub_private.family_deletion_markers (transaction_id, family_id)
  values (pg_catalog.txid_current(), old.id)
  on conflict do nothing;
  return old;
end;
$$;

create function familyhub_private.clear_family_deletion_marker()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
begin
  delete from familyhub_private.family_deletion_markers as marker
  where marker.transaction_id = pg_catalog.txid_current()
    and marker.family_id = old.id;
  return old;
end;
$$;

create function familyhub_private.assert_admin_after_update()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
begin
  if exists (
    select 1
    from old_members as old_row
    join new_members as new_row on new_row.id = old_row.id
    join public.families as f on f.id = old_row.family_id
    where old_row.role = 'admin'
      and (new_row.role <> 'admin' or new_row.family_id <> old_row.family_id)
      and not exists (
        select 1
        from public.family_members as remaining
        where remaining.family_id = old_row.family_id
          and remaining.role = 'admin'
      )
  ) then
    raise exception 'A family must retain at least one administrator.'
      using errcode = '23514';
  end if;
  return null;
end;
$$;

-- Families are created atomically with the caller as their first admin.
-- A profile must already exist; this function never creates auth users/profiles.
create function public.create_family(family_name text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  caller_id uuid := (select auth.uid());
  new_family_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication is required to create a family.'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.profiles as p where p.id = caller_id) then
    raise exception 'Create a profile before creating a family.'
      using errcode = '23503';
  end if;

  insert into public.families (name)
  values (family_name)
  returning id into new_family_id;

  insert into public.family_members (family_id, user_id, role)
  values (new_family_id, caller_id, 'admin');

  return new_family_id;
end;
$$;

alter table public.families enable row level security;
alter table public.profiles enable row level security;
alter table public.family_members enable row level security;
alter table public.grocery_lists enable row level security;
alter table public.grocery_items enable row level security;

-- Remove inherited/default table access first, then grant only the operations
-- needed by authenticated clients. No privileges or policies are given to anon.
revoke all on table
  public.families,
  public.profiles,
  public.family_members,
  public.grocery_lists,
  public.grocery_items
from public, anon, authenticated;

grant select, update (name), delete on public.families to authenticated;
grant select, insert (id, display_name), update (display_name) on public.profiles to authenticated;
grant select, insert (family_id, user_id, role), update (role), delete
  on public.family_members to authenticated;
grant select, insert (family_id, name), update (name), delete
  on public.grocery_lists to authenticated;
grant select, insert (list_id, name, quantity, is_completed, added_by),
  update (list_id, name, quantity, is_completed), delete
  on public.grocery_items to authenticated;

revoke all on function public.create_family(text) from public, anon, authenticated;
revoke all on function familyhub_private.is_family_member(uuid) from public, anon, authenticated;
revoke all on function familyhub_private.is_family_admin(uuid) from public, anon, authenticated;
revoke all on function familyhub_private.shares_family_with(uuid) from public, anon, authenticated;
revoke all on function familyhub_private.is_grocery_list_member(uuid) from public, anon, authenticated;
revoke all on function familyhub_private.lock_admin_removal() from public, anon, authenticated;
revoke all on function familyhub_private.assert_admin_after_delete() from public, anon, authenticated;
revoke all on function familyhub_private.assert_admin_after_update() from public, anon, authenticated;
revoke all on function familyhub_private.mark_family_deletion() from public, anon, authenticated;
revoke all on function familyhub_private.clear_family_deletion_marker() from public, anon, authenticated;

grant execute on function public.create_family(text) to authenticated;
-- RLS expressions need EXECUTE, but these helpers are outside public, so they
-- are not callable via PostgREST RPC under the standard Supabase API schema setup.
grant execute on function familyhub_private.is_family_member(uuid) to authenticated;
grant execute on function familyhub_private.is_family_admin(uuid) to authenticated;
grant execute on function familyhub_private.shares_family_with(uuid) to authenticated;
grant execute on function familyhub_private.is_grocery_list_member(uuid) to authenticated;

create trigger family_members_lock_admin_delete
  before delete on public.family_members
  for each row execute function familyhub_private.lock_admin_removal();

create trigger family_members_lock_admin_update
  before update on public.family_members
  for each row execute function familyhub_private.lock_admin_removal();

create trigger families_mark_deletion
  before delete on public.families
  for each row execute function familyhub_private.mark_family_deletion();

-- Deferred cleanup runs after the family-member FK cascade has completed.
create constraint trigger families_clear_deletion_marker
  after delete on public.families
  deferrable initially deferred
  for each row execute function familyhub_private.clear_family_deletion_marker();

-- Transition tables let the checks evaluate the final result of bulk statements.
-- A private transaction marker exempts only a family being deleted wholesale;
-- account deletion still must leave an administrator in every retained family.
create trigger family_members_assert_admin_after_delete
  after delete on public.family_members
  referencing old table as deleted_members
  for each statement execute function familyhub_private.assert_admin_after_delete();

create trigger family_members_assert_admin_after_update
  after update on public.family_members
  referencing old table as old_members new table as new_members
  for each statement execute function familyhub_private.assert_admin_after_update();

create policy families_select_member
  on public.families for select to authenticated
  using ((select familyhub_private.is_family_member(id)));

create policy families_update_admin
  on public.families for update to authenticated
  using ((select familyhub_private.is_family_admin(id)))
  with check ((select familyhub_private.is_family_admin(id)));

create policy families_delete_admin
  on public.families for delete to authenticated
  using ((select familyhub_private.is_family_admin(id)));

create policy profiles_select_self_or_family
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select familyhub_private.shares_family_with(id)));

create policy profiles_insert_self
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

create policy profiles_update_self
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy family_members_select_family
  on public.family_members for select to authenticated
  using ((select familyhub_private.is_family_member(family_id)));

create policy family_members_insert_admin
  on public.family_members for insert to authenticated
  with check ((select familyhub_private.is_family_admin(family_id)));

create policy family_members_update_admin
  on public.family_members for update to authenticated
  using ((select familyhub_private.is_family_admin(family_id)))
  with check ((select familyhub_private.is_family_admin(family_id)));

create policy family_members_delete_admin
  on public.family_members for delete to authenticated
  using ((select familyhub_private.is_family_admin(family_id)));

create policy grocery_lists_select_member
  on public.grocery_lists for select to authenticated
  using ((select familyhub_private.is_family_member(family_id)));

create policy grocery_lists_insert_member
  on public.grocery_lists for insert to authenticated
  with check ((select familyhub_private.is_family_member(family_id)));

create policy grocery_lists_update_member
  on public.grocery_lists for update to authenticated
  using ((select familyhub_private.is_family_member(family_id)))
  with check ((select familyhub_private.is_family_member(family_id)));

create policy grocery_lists_delete_member
  on public.grocery_lists for delete to authenticated
  using ((select familyhub_private.is_family_member(family_id)));

create policy grocery_items_select_member
  on public.grocery_items for select to authenticated
  using ((select familyhub_private.is_grocery_list_member(list_id)));

create policy grocery_items_insert_member
  on public.grocery_items for insert to authenticated
  with check (
    (select familyhub_private.is_grocery_list_member(list_id))
    and added_by = (select auth.uid())
  );

create policy grocery_items_update_member
  on public.grocery_items for update to authenticated
  using ((select familyhub_private.is_grocery_list_member(list_id)))
  with check ((select familyhub_private.is_grocery_list_member(list_id)));

create policy grocery_items_delete_member
  on public.grocery_items for delete to authenticated
  using ((select familyhub_private.is_grocery_list_member(list_id)));

commit;
