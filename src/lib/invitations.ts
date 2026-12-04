import { supabase } from './supabase'

export type InvitationPreview = { family_name: string; expires_at: string }
export type AcceptedInvitation = { family_id: string; family_name: string; member_id: string }
export type CreatedInvitation = { invitation_id: string; invitation_token: string; expires_at: string }

export function invitationLink(token: string) {
  return `${window.location.origin}${window.location.pathname}#invite=${token}`
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const { data, error } = await supabase.rpc('preview_family_invitation', { invitation_token: token })
  if (error) throw error
  const preview = data?.[0]
  if (!preview) throw new Error('Inbjudan kunde inte hittas.')
  return preview
}

export async function acceptInvitationById(invitationId: string): Promise<AcceptedInvitation> {
  const { data, error } = await supabase.rpc('accept_family_invitation', { p_invitation_id: invitationId })
  if (error) throw error
  const accepted = data?.[0]
  if (!accepted) throw new Error('Inbjudan kunde inte accepteras.')
  return accepted
}

export async function acceptInvitation(token: string): Promise<AcceptedInvitation> {
  const { data, error } = await supabase.rpc('accept_family_invitation', { invitation_token: token })
  if (error) throw error
  const accepted = data?.[0]
  if (!accepted) throw new Error('Inbjudan kunde inte accepteras.')
  return accepted
}
