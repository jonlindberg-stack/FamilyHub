-- Allow a verified invitee to accept an email-bound invitation by its existing
-- row ID after signup confirmation. The ID is only a selector: the RPC still
-- requires a confirmed session whose email matches the invitation.

begin;

drop function public.accept_family_invitation(text);

create function public.accept_family_invitation(
  invitation_token text default null,
  p_invitation_id uuid default null
)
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
  if (invitation_token is null) = (p_invitation_id is null) then
    raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
  end if;

  select u.email, u.email_confirmed_at
    into caller_email, email_confirmed_at
    from auth.users as u
   where u.id = caller_id;
  if caller_email is null or email_confirmed_at is null then
    raise exception 'Verify your email address before accepting an invitation.' using errcode = '42501';
  end if;

  if p_invitation_id is not null then
    select i.id, i.family_id, f.name, i.invited_email, i.status, i.expires_at
      into target_invitation_id, target_family_id, target_family_name,
           target_email, target_status, target_expiry
      from public.family_invitations as i
      join public.families as f on f.id = i.family_id
     where i.id = p_invitation_id
     for update of i;
  else
    if invitation_token !~ '^[0-9a-f]{64}$' then
      raise exception 'Invitation is invalid, expired, or unavailable.' using errcode = '22023';
    end if;

    select i.id, i.family_id, f.name, i.invited_email, i.status, i.expires_at
      into target_invitation_id, target_family_id, target_family_name,
           target_email, target_status, target_expiry
      from public.family_invitations as i
      join public.families as f on f.id = i.family_id
     where i.token_hash = familyhub_private.sha256_hex(invitation_token)
     for update of i;
  end if;

  if target_invitation_id is null
    or target_family_id is null
    or target_status is distinct from 'pending'
    or target_expiry is null
    or target_expiry <= now()
    or (p_invitation_id is not null and target_email is null)
    or (target_email is not null and target_email <> lower(btrim(caller_email))) then
    raise exception 'Invitation is invalid, expired, unavailable, or addressed to another email.' using errcode = '22023';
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

revoke all on function public.accept_family_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_family_invitation(text, uuid) to authenticated;

commit;
