begin;

alter table public.family_members
  add column birth_month smallint,
  add column birth_year integer,
  add constraint family_members_birth_month_check
    check (birth_month is null or birth_month between 1 and 12),
  add constraint family_members_birth_year_check
    check (birth_year is null or birth_year between 1900 and 2200);

-- The checked SECURITY DEFINER RPCs remain the only client write path for
-- family_members. Extend their arguments so child creation and editing remain
-- atomic and continue to authorize through the existing family-admin helper.
drop function public.create_household_member(uuid, text, text);

create function public.create_household_member(
  p_family_id uuid,
  p_display_name text,
  p_role text,
  p_birth_month smallint default null,
  p_birth_year integer default null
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
  if p_role <> 'child' and (p_birth_month is not null or p_birth_year is not null) then
    raise exception 'Birth information can only be set for child members.' using errcode = '22023';
  end if;
  if p_birth_month is not null and p_birth_month not between 1 and 12 then
    raise exception 'Birth month must be between 1 and 12.' using errcode = '22023';
  end if;
  if p_birth_year is not null and p_birth_year not between 1900 and extract(year from current_date)::integer then
    raise exception 'Birth year is invalid or in the future.' using errcode = '22023';
  end if;
  if p_birth_month is not null and p_birth_year = extract(year from current_date)::integer
    and p_birth_month > extract(month from current_date)::integer then
    raise exception 'Birth month is in the future.' using errcode = '22023';
  end if;

  insert into public.family_members (family_id, user_id, display_name, role, birth_month, birth_year)
  values (p_family_id, null, btrim(p_display_name), p_role, p_birth_month, p_birth_year)
  returning id into new_member_id;
  return new_member_id;
end;
$$;

drop function public.update_household_member(uuid, text, text);

create function public.update_household_member(
  p_member_id uuid,
  p_display_name text,
  p_role text,
  p_birth_month smallint default null,
  p_birth_year integer default null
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
  if p_role <> 'child' and (p_birth_month is not null or p_birth_year is not null) then
    raise exception 'Birth information can only be set for child members.' using errcode = '22023';
  end if;
  if p_birth_month is not null and p_birth_month not between 1 and 12 then
    raise exception 'Birth month must be between 1 and 12.' using errcode = '22023';
  end if;
  if p_birth_year is not null and p_birth_year not between 1900 and extract(year from current_date)::integer then
    raise exception 'Birth year is invalid or in the future.' using errcode = '22023';
  end if;
  if p_birth_month is not null and p_birth_year = extract(year from current_date)::integer
    and p_birth_month > extract(month from current_date)::integer then
    raise exception 'Birth month is in the future.' using errcode = '22023';
  end if;

  update public.family_members as fm
     set display_name = btrim(p_display_name),
         role = p_role,
         birth_month = case when p_role = 'child' then p_birth_month else null end,
         birth_year = case when p_role = 'child' then p_birth_year else null end
   where fm.id = p_member_id;
end;
$$;

revoke all on function public.create_household_member(uuid, text, text, smallint, integer) from public, anon, authenticated;
revoke all on function public.update_household_member(uuid, text, text, smallint, integer) from public, anon, authenticated;
grant execute on function public.create_household_member(uuid, text, text, smallint, integer) to authenticated;
grant execute on function public.update_household_member(uuid, text, text, smallint, integer) to authenticated;

commit;
