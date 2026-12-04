export type InvitationAcceptFailure = {
  retryable: boolean
  message: string
}

type SupabaseErrorLike = {
  code?: unknown
  status?: unknown
  message?: unknown
}

export function classifyInvitationAcceptError(error: unknown): InvitationAcceptFailure {
  const candidate = error && typeof error === 'object' ? error as SupabaseErrorLike : {}
  const code = typeof candidate.code === 'string' ? candidate.code : ''

  if (code === '22023') {
    return {
      retryable: false,
      message: 'Inbjudan är ogiltig, har gått ut, återkallats, redan använts eller är kopplad till en annan e-postadress. Kontrollera kontot eller be om en ny inbjudan.',
    }
  }

  if (code === '42501') {
    return {
      retryable: true,
      message: 'Kontrollera att e-posten är bekräftad och att du är inloggad med rätt konto. Försök sedan igen.',
    }
  }

  if (code === '23503') {
    return {
      retryable: true,
      message: 'Din profil håller på att bli klar. Försök igen om en liten stund.',
    }
  }

  const status = typeof candidate.status === 'number' ? candidate.status : 0
  if (status >= 400 && status < 500 && code) {
    return {
      retryable: false,
      message: 'Inbjudan kunde inte godkännas. Kontrollera kontot och öppna länken igen.',
    }
  }

  return {
    retryable: true,
    message: 'Det gick inte att ansluta till FamilyHub just nu. Kontrollera anslutningen och försök igen.',
  }
}
