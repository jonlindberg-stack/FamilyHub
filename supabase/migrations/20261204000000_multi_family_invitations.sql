-- Multi-family membership, household members, and private invitations.
-- Forward-only migration: the initial migration is intentionally unchanged.

begin;

-- Ensure pgcrypto exists for server-generated invitation entropy and hashing.
-- If it was installed in a different schema already, helper functions below
-- discover that schema from pg_catalog and still use qualified calls.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- A family member is a household person. The Auth profile link is optional so
-- children and other household members do not need Supabase Auth accounts.
alter table public.family_members
  add column display_name text;

update public.family_members as fm
set display_name = p.display_name
from public.profiles as p
where p.id = fm.user_id;

alter table public.family_members
  alter column user_id drop not null,
  alter column display_name set not null;

alter table public.family_members
  drop constraint family_members_role_check,
  drop constraint family_members_family_user_key,
  add constraint family_members_role_check
    check (role in ('admin', 'member', 'child')),
  add constraint family_members_admin_requires_account
    check (role <> 'admin' or user_id is not null),
  add constraint family_members_display_name_check
    check (length(btrim(display_name)) between 1 and 120);

create unique index family_members_family_user_unique_idx
  on public.family_members (family_id, user_id)
  where user_id is not null;
create index family_members_family_created_idx
  on public.family_members (family_id, created_at, id);

-- Invitation rows are deliberately not queryable by clients. RPCs return only
-- required metadata; token_hash is never returned by a function or view.
create table public.family_invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  invited_email text,
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked')),
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint family_invitations_state_check check (
    (status = 'pending' and accepted_by is null and accepted_at is null and revoked_at is null)
    or (status = 'accepted' and accepted_at is not null and revoked_at is null)
    or (status = 'revoked' and accepted_by is null and accepted_at is null and revoked_at is not null)
  ),
  constraint family_invitations_email_check check (
    invited_email is null
    or (invited_email = lower(btrim(invited_email)) and length(invited_email) between 3 and 254)
  )
);

create index family_invitations_family_status_expiry_idx
  on public.family_invitations (family_id, status, expires_at);
create index family_invitations_created_idx
  on public.family_invitations (family_id, created_at desc);

alter table public.family_invitations enable row level security;
revoke all on table public.family_invitations from public, anon, authenticated;

-- The private hash helper finds the installed pgcrypto schema from trusted
-- catalogs and builds only a schema-qualified call. No user-controlled SQL is
-- interpolated. The raw invitation token is neither stored nor sent to this
-- helper from the client.
create function familyhub_private.sha256_hex(value text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  crypto_schema text;
  hashed text;
begin
  select namespace.nspname
    into crypto_schema
    from pg_catalog.pg_extension as extension
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = extension.extnamespace
   where extension.extname = 'pgcrypto';

  if crypto_schema is null then
    raise exception 'The pgcrypto extension is required.' using errcode = '55000';
  end if;

  execute pg_catalog.format(
    'select pg_catalog.encode(%I.digest($1, $2), ''hex'')',
    crypto_schema
  ) into hashed using value, 'sha256';
  return hashed;
end;
$$;

create function familyhub_private.random_invitation_token()
returns text
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  crypto_schema text;
  token text;
begin
  select namespace.nspname
    into crypto_schema
    from pg_catalog.pg_extension as extension
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = extension.extnamespace
   where extension.extname = 'pgcrypto';

  if crypto_schema is null then
    raise exception 'The pgcrypto extension is required.' using errcode = '55000';
  end if;

  execute pg_catalog.format(
    'select pg_catalog.encode(%I.gen_random_bytes(32), ''hex'')',
    crypto_schema
  ) into token;
  return token;
end;
$$;

-- Create a family with the caller as its first authenticated household member.
create or replace function public.create_family(family_name text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_name text;
  new_family_id uuid;
begin
  if caller_id is null then
    raise exception 'Authentication is required to create a family.' using errcode = '42501';
  end if;

  select p.display_name into caller_name
    from public.profiles as p
   where p.id = caller_id;
  if caller_name is null then
    raise exception 'Create a profile before creating a family.' using errcode = '23503';
  end if;

  insert into public.families (name)
  values (family_name)
  returning id into new_family_id;

  insert into public.family_members (family_id, user_id, display_name, role)
  values (new_family_id, caller_id, caller_name, 'admin');

  return new_family_id;
end;
$$;

-- Only admins can add unlinked household members. New admin roles are assigned
-- only to authenticated accounts via update_household_member after acceptance.
create function public.create_household_member(
  p_family_id uuid,
  p_display_name text,
  p_role text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  new_member_id uuid;
begin
  if auth.uid() is null or not familyhub_private.is_family_admin(p_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;
  if p_role not in ('member', 'child') then
    raise exception 'Unlinked household members must have the member or child role.' using errcode = '22023';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) not between 1 and 120 then
    raise exception 'A valid display name is required.' using errcode = '22023';
  end if;

  insert into public.family_members (family_id, user_id, display_name, role)
  values (p_family_id, null, btrim(p_display_name), p_role)
  returning id into new_member_id;
  return new_member_id;
end;
$$;

create function public.update_household_member(
  p_member_id uuid,
  p_display_name text,
  p_role text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  member_family_id uuid;
  linked_user_id uuid;
begin
  select fm.family_id, fm.user_id
    into member_family_id, linked_user_id
    from public.family_members as fm
   where fm.id = p_member_id
   for update;

  if member_family_id is null
    or auth.uid() is null
    or not familyhub_private.is_family_admin(member_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;
  if p_role not in ('admin', 'member', 'child') then
    raise exception 'Invalid household role.' using errcode = '22023';
  end if;
  if p_role = 'admin' and linked_user_id is null then
    raise exception 'An administrator must have an authenticated account.' using errcode = '23514';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) not between 1 and 120 then
    raise exception 'A valid display name is required.' using errcode = '22023';
  end if;

  update public.family_members
     set display_name = btrim(p_display_name), role = p_role
   where id = p_member_id;
end;
$$;

create function public.remove_household_member(p_member_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  member_family_id uuid;
begin
  select fm.family_id into member_family_id
    from public.family_members as fm
   where fm.id = p_member_id
   for update;

  if member_family_id is null
    or auth.uid() is null
    or not familyhub_private.is_family_admin(member_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;

  delete from public.family_members where id = p_member_id;
end;
$$;

-- The raw token is generated server-side and returned once to the authenticated
-- admin for constructing a link. Only its SHA-256 hash is persisted. Listing
-- invitations never returns token_hash.
create function public.create_family_invitation(
  p_family_id uuid,
  p_invited_email text default null
)
returns table(invitation_id uuid, invitation_token text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  caller_id uuid := (select auth.uid());
  normalized_email text;
  raw_token text;
  new_id uuid;
  new_expiry timestamptz;
begin
  if caller_id is null or not familyhub_private.is_family_admin(p_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;

  normalized_email := nullif(lower(btrim(p_invited_email)), '');
  if normalized_email is not null and (
    length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ) then
    raise exception 'A valid invitation email address is required.' using errcode = '22023';
  end if;

  raw_token := familyhub_private.random_invitation_token();
  new_expiry := now() + interval '7 days';

  insert into public.family_invitations (
    family_id, invited_by, invited_email, token_hash, expires_at
  ) values (
    p_family_id, caller_id, normalized_email,
    familyhub_private.sha256_hex(raw_token), new_expiry
  ) returning id into new_id;

  invitation_id := new_id;
  invitation_token := raw_token;
  expires_at := new_expiry;
  return next;
end;
$$;

create function public.list_family_invitations(p_family_id uuid)
returns table(
  invitation_id uuid,
  invited_email text,
  status text,
  expires_at timestamptz,
  created_at timestamptz,
  accepted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
set row_security = off
as $$
begin
  if auth.uid() is null or not familyhub_private.is_family_admin(p_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;

  return query
  select i.id, i.invited_email, i.status, i.expires_at, i.created_at, i.accepted_at
    from public.family_invitations as i
   where i.family_id = p_family_id
   order by i.created_at desc;
end;
$$;

create function public.revoke_family_invitation(p_invitation_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  target_family_id uuid;
  target_status text;
begin
  select i.family_id, i.status
    into target_family_id, target_status
    from public.family_invitations as i
   where i.id = p_invitation_id
   for update;

  if target_family_id is null
    or auth.uid() is null
    or not familyhub_private.is_family_admin(target_family_id) then
    raise exception 'Family administrator access is required.' using errcode = '42501';
  end if;
  if target_status <> 'pending' then
    raise exception 'Only pending invitations can be revoked.' using errcode = '22023';
  end if;

  update public.family_invitations
     set status = 'revoked', revoked_at = now()
   where id = p_invitation_id and status = 'pending';
end;
$$;

create function public.preview_family_invitation(invitation_token text)
returns table(family_name text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_email text;
  email_confirmed_at timestamptz;
begin
  if caller_id is null then
    raise exception 'Sign in to view this invitation.' using errcode = '42501';
  end if;
  if invitation_token is null or invitation_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
  end if;

  select u.email, u.email_confirmed_at
    into caller_email, email_confirmed_at
    from auth.users as u
   where u.id = caller_id;
  if caller_email is null or email_confirmed_at is null then
    raise exception 'Verify your email address before accepting an invitation.' using errcode = '42501';
  end if;

  return query
  select f.name, i.expires_at
    from public.family_invitations as i
    join public.families as f on f.id = i.family_id
   where i.token_hash = familyhub_private.sha256_hex(invitation_token)
     and i.status = 'pending'
     and i.expires_at > now()
     and (i.invited_email is null or i.invited_email = lower(btrim(caller_email)));

  if not found then
    raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
  end if;
end;
$$;

create function public.accept_family_invitation(invitation_token text)
returns table(family_id uuid, family_name text, member_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
set row_security = off
as $$
declare
  caller_id uuid := (select auth.uid());
  caller_email text;
  email_confirmed_at timestamptz;
  target_invitation_id uuid;
  target_family_id uuid;
  target_family_name text;
  target_email text;
  target_status text;
  target_expiry timestamptz;
  caller_name text;
  new_member_id uuid;
begin
  if caller_id is null then
    raise exception 'Sign in to accept this invitation.' using errcode = '42501';
  end if;
  if invitation_token is null or invitation_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
  end if;

  select u.email, u.email_confirmed_at
    into caller_email, email_confirmed_at
    from auth.users as u
   where u.id = caller_id;
  if caller_email is null or email_confirmed_at is null then
    raise exception 'Verify your email address before accepting an invitation.' using errcode = '42501';
  end if;

  select i.id, i.family_id, f.name, i.invited_email, i.status, i.expires_at
    into target_invitation_id, target_family_id, target_family_name,
         target_email, target_status, target_expiry
    from public.family_invitations as i
    join public.families as f on f.id = i.family_id
   where i.token_hash = familyhub_private.sha256_hex(invitation_token)
   for update of i;

  if target_invitation_id is null
    or target_status <> 'pending'
    or target_expiry <= now()
    or (target_email is not null and target_email <> lower(btrim(caller_email))) then
    raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
  end if;

  select p.display_name into caller_name
    from public.profiles as p
   where p.id = caller_id;
  if caller_name is null then
    raise exception 'Your FamilyHub profile is not ready yet.' using errcode = '23503';
  end if;

  insert into public.family_members (family_id, user_id, display_name, role)
  values (target_family_id, caller_id, caller_name, 'member')
  on conflict (family_id, user_id) where user_id is not null do nothing
  returning id into new_member_id;

  if new_member_id is null then
    select fm.id into new_member_id
      from public.family_members as fm
     where fm.family_id = target_family_id and fm.user_id = caller_id;
  end if;

  update public.family_invitations
     set status = 'accepted', accepted_by = caller_id, accepted_at = now()
   where id = target_invitation_id and status = 'pending';

  family_id := target_family_id;
  family_name := target_family_name;
  member_id := new_member_id;
  return next;
end;
$$;

-- The family_members relation is now managed only through checked RPCs.
drop policy if exists family_members_insert_admin on public.family_members;
drop policy if exists family_members_update_admin on public.family_members;
drop policy if exists family_members_delete_admin on public.family_members;
revoke insert, update, delete on public.family_members from public, anon, authenticated;
revoke insert (family_id, user_id, role), update (role)
  on public.family_members from authenticated;
grant select on public.family_members to authenticated;

-- Revoke all client access to invitation rows. The table remains RLS-enabled
-- with no client policies; authorized RPCs perform all reads and writes.
revoke all on table public.family_invitations from public, anon, authenticated;

revoke all on function familyhub_private.sha256_hex(text) from public, anon, authenticated;
revoke all on function familyhub_private.random_invitation_token() from public, anon, authenticated;
revoke all on function public.create_family(text) from public, anon, authenticated;
revoke all on function public.create_household_member(uuid, text, text) from public, anon, authenticated;
revoke all on function public.update_household_member(uuid, text, text) from public, anon, authenticated;
revoke all on function public.remove_household_member(uuid) from public, anon, authenticated;
revoke all on function public.create_family_invitation(uuid, text) from public, anon, authenticated;
revoke all on function public.list_family_invitations(uuid) from public, anon, authenticated;
revoke all on function public.revoke_family_invitation(uuid) from public, anon, authenticated;
revoke all on function public.preview_family_invitation(text) from public, anon, authenticated;
revoke all on function public.accept_family_invitation(text) from public, anon, authenticated;

grant execute on function public.create_family(text) to authenticated;
grant execute on function public.create_household_member(uuid, text, text) to authenticated;
grant execute on function public.update_household_member(uuid, text, text) to authenticated;
grant execute on function public.remove_household_member(uuid) to authenticated;
grant execute on function public.create_family_invitation(uuid, text) to authenticated;
grant execute on function public.list_family_invitations(uuid) to authenticated;
grant execute on function public.revoke_family_invitation(uuid) to authenticated;
grant execute on function public.preview_family_invitation(text) to authenticated;
grant execute on function public.accept_family_invitation(text) to authenticated;

commit;
