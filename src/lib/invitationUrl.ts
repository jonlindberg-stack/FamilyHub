export type CapturedInvitation = {
  invitationId: string | null
  invitedEmail: string | null
  token: string | null
  present: boolean
  invalid: boolean
  cleanedUrl: string
}

const tokenPattern = /^[a-f0-9]{64}$/i
const invitationIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i

export function extractInvitationToken(input: string): string | null {
  const value = input.trim()
  if (tokenPattern.test(value)) return value.toLowerCase()

  try {
    const url = new URL(value)
    const fragment = url.hash.replace(/^#/, '')
    const token = new URLSearchParams(fragment).get('invite')
    if (token && tokenPattern.test(token)) return token.toLowerCase()
    const pathToken = fragment.match(/^\/?invite\/([a-f0-9]{64})$/i)?.[1]
    return pathToken?.toLowerCase() ?? null
  } catch {
    const fragment = value.replace(/^#/, '')
    const token = new URLSearchParams(fragment).get('invite')
    if (token && tokenPattern.test(token)) return token.toLowerCase()
    const pathToken = fragment.match(/^\/?invite\/([a-f0-9]{64})$/i)?.[1]
    return pathToken?.toLowerCase() ?? null
  }
}

export function extractInvitationId(input: string): string | null {
  const value = input.trim()
  if (invitationIdPattern.test(value)) return value.toLowerCase()
  try {
    const url = new URL(value)
    const queryId = url.searchParams.get('invitation_id')
    if (queryId && invitationIdPattern.test(queryId)) return queryId.toLowerCase()
    const fragmentId = new URLSearchParams(url.hash.replace(/^#/, '')).get('invitation_id')
    return fragmentId && invitationIdPattern.test(fragmentId) ? fragmentId.toLowerCase() : null
  } catch {
    const fragmentId = new URLSearchParams(value.replace(/^#/, '')).get('invitation_id')
    return fragmentId && invitationIdPattern.test(fragmentId) ? fragmentId.toLowerCase() : null
  }
}

export function extractInvitedEmail(input: string): string | null {
  try {
    const url = new URL(input.trim())
    return normalizedEmail(new URLSearchParams(url.hash.replace(/^#/, '')).get('email'))
  } catch {
    return normalizedEmail(new URLSearchParams(input.trim().replace(/^#/, '')).get('email'))
  }
}

function normalizedEmail(value: string | null) {
  const email = value?.trim().toLowerCase() ?? ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export function captureInvitationFromUrl(href: string): CapturedInvitation {
  const url = new URL(href)
  const queryId = url.searchParams.get('invitation_id')
  const hasLegacySecretQuery = url.searchParams.has('invite') || url.searchParams.has('continue')
  url.searchParams.delete('invite')
  url.searchParams.delete('continue')

  const fragment = url.hash.replace(/^#/, '')
  const fragmentParams = new URLSearchParams(fragment)
  const fragmentId = fragmentParams.get('invitation_id')
  const fragmentToken = fragmentParams.get('invite')
  const emailValue = normalizedEmail(fragmentParams.get('email'))
  const hasInvitation = Boolean(queryId || fragmentId || fragmentToken || hasLegacySecretQuery)
  const validQueryId = Boolean(queryId && invitationIdPattern.test(queryId))
  const validFragmentId = Boolean(fragmentId && invitationIdPattern.test(fragmentId))
  const validToken = Boolean(fragmentToken && tokenPattern.test(fragmentToken))
  const hasConflictingCredentials = Boolean((queryId && !validQueryId) || (fragmentId && !validFragmentId)
    || (fragmentId && fragmentToken) || hasLegacySecretQuery)
  const idFromFragment = validFragmentId ? fragmentId!.toLowerCase() : null
  const invitationId = hasConflictingCredentials ? null : idFromFragment ?? (validQueryId ? queryId!.toLowerCase() : null)
  const token = !hasConflictingCredentials && !invitationId && validToken ? fragmentToken!.toLowerCase() : null
  const invalid = hasInvitation && (hasConflictingCredentials || (!invitationId && !token)
    || (idFromFragment !== null && emailValue === null))

  return {
    invitationId: invalid ? null : invitationId,
    invitedEmail: invalid ? null : idFromFragment ? emailValue : null,
    token: invalid ? null : token,
    present: hasInvitation,
    invalid,
    cleanedUrl: `${url.pathname}${url.search}${url.hash}`,
  }
}

export function invitationAuthReturnUrl(origin: string, pathname: string, invitationId: string) {
  const url = new URL(pathname, origin)
  url.searchParams.set('invitation_id', invitationId)
  return url.toString()
}

export function clearInvitationFromUrl(href: string) {
  const url = new URL(href)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  fragment.delete('invitation_id')
  fragment.delete('email')
  fragment.delete('invite')
  const cleanFragment = fragment.toString()
  url.hash = cleanFragment ? `#${cleanFragment}` : ''
  url.searchParams.delete('invitation_id')
  url.searchParams.delete('invite')
  url.searchParams.delete('continue')
  return `${url.pathname}${url.search}${url.hash}`
}
