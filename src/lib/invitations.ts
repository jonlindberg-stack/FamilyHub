import { supabase } from './supabase'

export type InvitationPreview = { family_name: string; expires_at: string }
export type AcceptedInvitation = { family_id: string; family_name: string; member_id: string }
export type CreatedInvitation = { invitation_id: string; invitation_token: string; expires_at: string }

export function extractInvitationToken(input: string): string | null {
  const value = input.trim()
  const matchToken = (token: string | null | undefined) => token && /^[a-f0-9]{64}$/i.test(token) ? token.toLowerCase() : null
  if (/^[a-f0-9]{64}$/i.test(value)) return value.toLowerCase()

  try {
    const url = new URL(value)
    const fragment = url.hash.replace(/^#/, '')
    const queryToken = new URLSearchParams(fragment).get('invite')
    if (queryToken) return matchToken(queryToken)
    const pathToken = fragment.match(/^\/?invite\/([a-f0-9]{64})$/i)?.[1]
    return matchToken(pathToken)
  } catch {
    const fragment = value.replace(/^#/, '')
    const queryToken = new URLSearchParams(fragment).get('invite')
    if (queryToken) return matchToken(queryToken)
    const pathToken = fragment.match(/^\/?invite\/([a-f0-9]{64})$/i)?.[1]
    return matchToken(pathToken)
  }
}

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

export async function acceptInvitation(token: string): Promise<AcceptedInvitation> {
  const { data, error } = await supabase.rpc('accept_family_invitation', { invitation_token: token })
  if (error) throw error
  const accepted = data?.[0]
  if (!accepted) throw new Error('Inbjudan kunde inte accepteras.')
  return accepted
}
