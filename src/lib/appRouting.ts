export type AuthRouteMode = 'login' | 'signup'

export function appPathWithInvitation(invitationId: string | null, invitationToken: string | null): string {
  if (invitationId) return `/app?invitation_id=${encodeURIComponent(invitationId)}`
  if (invitationToken) return `/app#invite=${encodeURIComponent(invitationToken)}`
  return '/app'
}

export function authPathForProtectedApp(
  search: string,
  hash: string,
  hasInvitation: boolean,
): string {
  return `${hasInvitation ? '/signup' : '/login'}${search}${hash}`
}

export function authPathForMode(mode: AuthRouteMode, search: string, hash: string): string {
  return `/${mode}${search}${hash}`
}
