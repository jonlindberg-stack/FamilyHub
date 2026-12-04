import { supabase } from './supabase'
import type { ChildBirthSelection } from './childAge'

export type HouseholdRole = 'admin' | 'member' | 'child'

export type HouseholdMember = {
  id: string
  display_name: string
  role: HouseholdRole
  user_id: string | null
  created_at: string
  birth_month: number | null
  birth_year: number | null
}

export type InvitationSummary = {
  invitation_id: string
  invited_email: string | null
  status: string
  expires_at: string
  created_at: string
  accepted_at: string | null
}

export async function loadFamilyManagement(familyId: string, isAdmin: boolean) {
  const membersResult = await supabase.from('family_members')
    .select('id, display_name, role, user_id, created_at, birth_month, birth_year')
    .eq('family_id', familyId)
    .order('created_at', { ascending: true })
  if (membersResult.error) throw membersResult.error

  if (!isAdmin) {
    return { members: membersResult.data as HouseholdMember[], invitations: [] as InvitationSummary[] }
  }

  const invitationsResult = await supabase.rpc('list_family_invitations', { p_family_id: familyId })
  if (invitationsResult.error) throw invitationsResult.error
  return {
    members: membersResult.data as HouseholdMember[],
    invitations: invitationsResult.data as InvitationSummary[],
  }
}

export async function createHouseholdMember(familyId: string, displayName: string, role: 'member' | 'child', birth: ChildBirthSelection = { birthMonth: null, birthYear: null }) {
  const { error } = await supabase.rpc('create_household_member', {
    p_family_id: familyId,
    p_display_name: displayName,
    p_role: role,
    p_birth_month: birth.birthMonth,
    p_birth_year: birth.birthYear,
  })
  if (error) throw error
}

export async function updateHouseholdMember(memberId: string, displayName: string, role: HouseholdRole, birth: ChildBirthSelection) {
  const { error } = await supabase.rpc('update_household_member', {
    p_member_id: memberId,
    p_display_name: displayName,
    p_role: role,
    p_birth_month: birth.birthMonth,
    p_birth_year: birth.birthYear,
  })
  if (error) throw error
}

export async function removeHouseholdMember(memberId: string) {
  const { error } = await supabase.rpc('remove_household_member', { p_member_id: memberId })
  if (error) throw error
}

export async function createFamilyInvitation(familyId: string, invitedEmail: string | null): Promise<{ link: string; expiresAt: string }> {
  const { data, error } = await supabase.rpc('create_family_invitation', {
    p_family_id: familyId,
    p_invited_email: invitedEmail,
  })
  if (error) throw error
  const created = data?.[0]
  if (!created) throw new Error('Inbjudningslänken kunde inte skapas.')
  const link = invitedEmail
    ? `${window.location.origin}${window.location.pathname}#invitation_id=${created.invitation_id}&email=${encodeURIComponent(invitedEmail.trim().toLowerCase())}`
    : `${window.location.origin}${window.location.pathname}#invite=${created.invitation_token}`
  return {
    link,
    expiresAt: created.expires_at,
  }
}

export async function revokeFamilyInvitation(invitationId: string) {
  const { error } = await supabase.rpc('revoke_family_invitation', { p_invitation_id: invitationId })
  if (error) throw error
}
