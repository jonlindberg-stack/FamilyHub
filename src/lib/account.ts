import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type FamilyRole = 'admin' | 'member' | 'child'

export type FamilyProfile = {
  id: string
  display_name: string
}

export type FamilySummary = {
  id: string
  name: string
  role: FamilyRole
}

export type AccountSnapshot = {
  profile: FamilyProfile
  families: FamilySummary[]
}

function displayNameFor(user: User) {
  const metadataName = user.user_metadata?.display_name
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim()
  const emailName = user.email?.split('@')[0]?.replace(/[._-]+/g, ' ').trim()
  return emailName || 'Familjemedlem'
}

export async function loadAccount(user: User): Promise<AccountSnapshot> {
  const profileResult = await supabase
    .from('profiles')
    .select('id, display_name')
    .eq('id', user.id)
    .maybeSingle()

  if (profileResult.error) throw profileResult.error

  let profile = profileResult.data as FamilyProfile | null
  if (!profile) {
    const insertResult = await supabase
      .from('profiles')
      .insert({ id: user.id, display_name: displayNameFor(user) })
      .select('id, display_name')
      .single()

    if (insertResult.error?.code === '23505') {
      const retryResult = await supabase
        .from('profiles')
        .select('id, display_name')
        .eq('id', user.id)
        .single()
      if (retryResult.error) throw retryResult.error
      profile = retryResult.data as FamilyProfile
    } else if (insertResult.error) {
      throw insertResult.error
    } else {
      profile = insertResult.data as FamilyProfile
    }
  }

  const membershipResult = await supabase
    .from('family_members')
    .select('family_id, role')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })

  if (membershipResult.error) throw membershipResult.error
  if (!membershipResult.data.length) return { profile, families: [] }

  const familyIds = [...new Set(membershipResult.data.map(membership => membership.family_id))]
  const familyResult = await supabase
    .from('families')
    .select('id, name')
    .in('id', familyIds)

  if (familyResult.error) throw familyResult.error

  const familyById = new Map(familyResult.data.map(family => [family.id, family]))
  const families = membershipResult.data.flatMap(membership => {
    const family = familyById.get(membership.family_id)
    return family ? [{ ...family, role: membership.role }] : []
  })

  return { profile, families }
}

export function friendlyError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message.toLowerCase() : ''
  if (message.includes('invalid login credentials')) return 'E-postadressen eller lösenordet stämmer inte.'
  if (message.includes('email not confirmed')) return 'Bekräfta din e-postadress innan du loggar in.'
  if (message.includes('user already registered')) return 'Det finns redan ett konto med den e-postadressen. Logga in i stället.'
  if (message.includes('password should be at least') || message.includes('weak_password')) return 'Välj ett starkare lösenord.'
  if (message.includes('rate limit') || message.includes('too many requests')) return 'För många försök. Vänta en stund och försök igen.'
  if (message.includes('profiles') || message.includes('family_members') || message.includes('families') || message.includes('create_family')) {
    return 'FamilyHub-databasen är inte redo ännu. Kontrollera att databasmigreringen är tillämpad.'
  }
  return fallback
}
